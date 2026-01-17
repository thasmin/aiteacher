import { expo } from "@better-auth/expo";
import { getRequestHeaders, getRequestIP } from "@tanstack/react-start/server";
import { betterAuth } from "better-auth";
import { anonymous, emailOTP, magicLink } from "better-auth/plugins";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import dayjs from "dayjs";
import { log, logError, notifyBugsnag } from "../../postgres/utils";
import { trackAnalytics } from "./analytics";
import db, { dialect } from "./db/db";
import { toError } from "./errors";
import { sendLoopsTransactionalEmail } from "./loops";
import { e2eSignIn } from "./plugins/e2e-sign-in";
import { oneStepSignUp } from "./plugins/one-step-signup";
import { trackFbServerEvent } from "./serverTracking";
import { getStripeClient, syncUserSubscriptions } from "./stripe";

/**
 * Check if an email has exceeded the rate limit for magic link/OTP requests
 * @returns true if rate limited (>= 5 requests in last 5 minutes), false otherwise
 */
export async function isRateLimited(email: string): Promise<boolean> {
	const RATE_LIMIT_MINUTES = 5;
	const lastRequests = await db
		.selectFrom("magicLinkRequests")
		.select(["id", "createdAt"])
		.where("email", "=", email)
		.where(
			"createdAt",
			">",
			dayjs().subtract(RATE_LIMIT_MINUTES, "minute").toDate(),
		)
		.orderBy("createdAt", "desc")
		.limit(5)
		.execute();

	return lastRequests.length >= 5;
}

/**
 * Transfer all user data from anonymous user to real user during account linking
 */
export async function transferAnonymousUserData(
	anonymousUserId: string,
	newUserId: string,
): Promise<void> {
	await db.transaction().execute(async (trx) => {
		await trx
			.updateTable("aluSessions")
			.set({ userId: newUserId })
			.where("userId", "=", anonymousUserId)
			.execute();
		await trx
			.updateTable("flashcards")
			.set({ userId: newUserId })
			.where("userId", "=", anonymousUserId)
			.execute();
		await trx
			.updateTable("subscriptions")
			.set({ userId: newUserId })
			.where("userId", "=", anonymousUserId)
			.execute();
		await trx
			.updateTable("titlePurchases")
			.set({ userId: newUserId })
			.where("userId", "=", anonymousUserId)
			.execute();
		await trx
			.updateTable("knowledgeGapScores")
			.set({ userId: newUserId })
			.where("userId", "=", anonymousUserId)
			.execute();
	});
}

/**
 * Delete all user data in the correct order (respecting foreign key constraints)
 */
export async function deleteUserData(userId: string): Promise<void> {
	await db.transaction().execute(async (trx) => {
		// Delete ALU-related data in correct order
		await trx
			.deleteFrom("kgsAuditLog")
			.where("userId", "=", userId)
			.execute();
		await trx
			.deleteFrom("knowledgeGapScores")
			.where("userId", "=", userId)
			.execute();
		await trx
			.deleteFrom("aluAnswers")
			.where((eb) =>
				eb(
					"sessionId",
					"in",
					eb
						.selectFrom("aluSessions")
						.select("id")
						.where("userId", "=", userId),
				),
			)
			.execute();
		await trx
			.deleteFrom("aluSessions")
			.where("userId", "=", userId)
			.execute();
		await trx.deleteFrom("flashcards").where("userId", "=", userId).execute();
		await trx
			.deleteFrom("subscriptions")
			.where("userId", "=", userId)
			.execute();
		await trx
			.deleteFrom("titlePurchases")
			.where("userId", "=", userId)
			.execute();
	});
}

const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
const google =
	GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET
		? { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET }
		: undefined;
const { FACEBOOK_APP_ID, FACEBOOK_APP_SECRET } = process.env;
const facebook =
	FACEBOOK_APP_ID && FACEBOOK_APP_SECRET
		? { clientId: FACEBOOK_APP_ID, clientSecret: FACEBOOK_APP_SECRET }
		: undefined;

export const auth = betterAuth({
	appName: "Knowledge Gap Guide",
	database: { type: "postgres", dialect },
	session: {
		modelName: "sessions",
		fields: {
			expiresAt: "expires_at",
			createdAt: "created_at",
			updatedAt: "updated_at",
			ipAddress: "ip_address",
			userAgent: "user_agent",
			userId: "user_id",
		},
	},
	user: {
		modelName: "users",
		additionalFields: {
			stripe_customer_id: { type: "string" },
			role: {
				type: "string",
				defaultValue: "student",
				input: false,
				required: true,
			},
		},
		fields: {
			createdAt: "created_at",
			updatedAt: "updated_at",
		},
		deleteUser: {
			enabled: true,
			afterDelete: async (user) => {
				await deleteUserData(user.id);
			},
		},
	},
	account: {
		accountLinking: { enabled: true },
		fields: {
			accountId: "account_id",
			providerId: "provider_id",
			userId: "user_id",
			accessToken: "access_token",
			refreshToken: "refresh_token",
			idToken: "id_token",
			accessTokenExpiresAt: "access_token_expires_at",
			refreshTokenExpiresAt: "refresh_token_expires_at",
			createdAt: "created_at",
			updatedAt: "updated_at",
		},
	},
	verification: {
		fields: {
			expiresAt: "expires_at",
			createdAt: "created_at",
			updatedAt: "updated_at",
		},
	},
	plugins: [
		expo(),
		e2eSignIn(),
		anonymous({
			schema: {
				user: {
					fields: {
						isAnonymous: "is_anonymous",
					},
				},
			},
			onLinkAccount: async ({ anonymousUser, newUser }) => {
				await transferAnonymousUserData(anonymousUser.user.id, newUser.user.id);
			},
		}),
		oneStepSignUp(),
		magicLink({
			sendMagicLink: async ({ email, url }) => {
				const ipAddress = getRequestIP() || "unknown";

				if (await isRateLimited(email)) {
					// biome-ignore lint/suspicious/noConsole: not sure a better place for this
					console.warn(`Rate limited magic link to ${email}.`);
					return;
				}

				// Skip sending emails in test mode
				if (process.env.NODE_ENV === "test") {
					log(
						`[TEST MODE] Skipping magic link email to ${email}. Link: ${url}`,
					);
					await db
						.insertInto("magicLinkRequests")
						.values({ email, ipAddress: ipAddress.toString() })
						.execute();
					return;
				}

				try {
					const templateId = process.env.LOOPS_MAGIC_LINK_TEMPLATE_ID;
					if (!templateId) {
						throw new Error(
							"LOOPS_MAGIC_LINK_TEMPLATE_ID environment variable is not set",
						);
					}

					await sendLoopsTransactionalEmail({
						email,
						transactionalId: templateId,
						dataVariables: { magicLink: url },
					});

					await db
						.insertInto("magicLinkRequests")
						.values({ email, ipAddress: ipAddress.toString() })
						.execute();
				} catch (error) {
					logError(
						`Error sending magic link to ${email}: ${JSON.stringify(error)}`,
					);
					notifyBugsnag(`Error sending magic link to ${email}`, toError(error));
					return;
				}
			},
		}),
		emailOTP({
			async sendVerificationOTP({ email, otp, type }) {
				if (type !== "sign-in") return;
				const ipAddress = getRequestIP() || "unknown";

				if (await isRateLimited(email)) {
					// biome-ignore lint/suspicious/noConsole: not sure a better place for this
					console.warn(`Rate limited OTP to ${email}.`);
					return;
				}

				// Skip sending emails in test mode
				if (process.env.NODE_ENV === "test") {
					log(`[TEST MODE] Skipping OTP email to ${email}. OTP: ${otp}`);
					await db
						.insertInto("magicLinkRequests")
						.values({ email, ipAddress: ipAddress.toString() })
						.execute();
					return;
				}

				try {
					const templateId = process.env.LOOPS_OTP_TEMPLATE_ID;
					if (!templateId) {
						throw new Error(
							"LOOPS_OTP_TEMPLATE_ID environment variable is not set",
						);
					}

					await sendLoopsTransactionalEmail({
						email,
						transactionalId: templateId,
						dataVariables: { otpCode: otp },
					});

					await db
						.insertInto("magicLinkRequests")
						.values({ email, ipAddress: ipAddress.toString() })
						.execute();
				} catch (error) {
					logError(`Error sending OTP to ${email}: ${JSON.stringify(error)}`);
					notifyBugsnag(`Error sending OTP to ${email}`, toError(error));
					return;
				}
			},
		}),
		tanstackStartCookies(),
	],
	trustedOrigins: [
		"aiteacher://",
		"http://localhost:7334",
		"exp://192.168.4.188:8081",
		"knowledgegap.guide",
	],
	socialProviders: { google, facebook },
	databaseHooks: {
		user: {
			create: {
				after: async (user) => {
					if (user.isAnonymous) return;
					const stripe = getStripeClient();
					if (!stripe) return;
					const stripeCustomer = await stripe.customers.create({
						email: user.email,
						name: user.name,
					});
					await db
						.updateTable("users")
						.set({ stripeCustomerId: stripeCustomer.id })
						.where("id", "=", user.id)
						.execute();

					// Track user registration
					await trackAnalytics("user_registered", user.id, {
						email: user.email,
						name: user.name,
					});

					// Track registration with Facebook Conversions API
					await trackFbServerEvent({
						eventName: "CompleteRegistration",
						email: user.email,
						eventSourceUrl: "https://knowledgegap.guide",
					});
				},
			},
		},
		session: {
			create: {
				after: async (session) => {
					// Get user info
					const user = await db
						.selectFrom("users")
						.select(["stripeCustomerId", "email", "name", "isAnonymous"])
						.where("id", "=", session.userId)
						.executeTakeFirst();

					if (!user) return;

					// Sync Stripe subscriptions
					if (user.stripeCustomerId) {
						syncUserSubscriptions(session.userId, user.stripeCustomerId);
					}

					// Track user login for non-anonymous users
					if (!user.isAnonymous) {
						// Track login event which will sync user info to Loops
						// This ensures Loops has the latest user information
						await trackAnalytics("user_login", session.userId, {
							email: user.email,
							name: user.name,
						});
					}
				},
			},
		},
	},
});

export const toUser = (
	session: Awaited<ReturnType<typeof auth.api.getSession>>,
) => {
	if (!session) return null;
	return {
		id: session.session.id,
		userId: session.user.id,
		name: session.user.name,
		email: session.user.email,
		stripeCustomerId: session.user.stripe_customer_id,
		role: session.user.role,
	};
};

export const getSession = async () => {
	const headers = getRequestHeaders() as unknown as Headers;
	return toUser(await auth.api.getSession({ headers }));
};
