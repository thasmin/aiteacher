import { expo } from "@better-auth/expo";
import { getRequestHeaders, getRequestIP } from "@tanstack/react-start/server";
import { betterAuth } from "better-auth";
import { anonymous, emailOTP, magicLink } from "better-auth/plugins";
import { reactStartCookies } from "better-auth/react-start";
import dayjs from "dayjs";
import { Resend } from "resend";
import { log, logError, notifyBugsnag } from "../../postgres/utils";
import db, { dialect } from "./db/db";
import {
	generateMagicLinkEmail,
	generateMagicLinkEmailText,
	generateOtpEmail,
	generateOtpEmailText,
} from "./emailTemplates";
import { getStripeClient, syncUserSubscriptions } from "./stripe";

const resend = new Resend(process.env.RESEND_API_KEY || "re_test_dummy_key");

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
				const userId = user.id;
				await db.transaction().execute(async (trx) => {
					await trx
						.deleteFrom("answers")
						.where("userId", "=", userId)
						.execute();
					await trx
						.deleteFrom("questions")
						.where((eb) =>
							eb(
								"evalId",
								"in",
								eb
									.selectFrom("evaluations")
									.select("id")
									.where("userId", "=", userId),
							),
						)
						.execute();
					await trx
						.deleteFrom("evaluations")
						.where("userId", "=", userId)
						.execute();
					await trx
						.deleteFrom("chapterAssessments")
						.where("userId", "=", userId)
						.execute();
					await trx
						.deleteFrom("flashcards")
						.where("userId", "=", userId)
						.execute();
					await trx
						.deleteFrom("subscriptions")
						.where("userId", "=", userId)
						.execute();
					await trx
						.deleteFrom("titlePurchases")
						.where("userId", "=", userId)
						.execute();
				});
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
		anonymous({
			schema: {
				user: {
					fields: {
						isAnonymous: "is_anonymous",
					},
				},
			},
			onLinkAccount: async ({ anonymousUser, newUser }) => {
				const anonymousUserId = anonymousUser.user.id;
				const newUserId = newUser.user.id;
				await db.transaction().execute(async (trx) => {
					await trx
						.updateTable("answers")
						.set({ userId: newUserId })
						.where("userId", "=", anonymousUserId)
						.execute();
					await trx
						.updateTable("evaluations")
						.set({ userId: newUserId })
						.where("userId", "=", anonymousUserId)
						.execute();
					await trx
						.updateTable("chapterAssessments")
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
				});
			},
		}),
		magicLink({
			sendMagicLink: async ({ email, url }) => {
				// biome-ignore lint/suspicious/noConsole: E2E debugging
				console.log(`[sendMagicLink] Called for ${email}, E2E_TEST=${process.env.E2E_TEST}, PORT=${process.env.PORT}`);

				const RATE_LIMIT_MINUTES = 5;
				const ipAddress = getRequestIP() || "unknown";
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

				// biome-ignore lint/suspicious/noConsole: E2E debugging
				console.log(`[sendMagicLink] Found ${lastRequests.length} recent requests`);

				if (lastRequests.length >= 5) {
					const elapsedMinutes = dayjs().diff(
						lastRequests[4].createdAt,
						"minute",
					);
					const remainingMinutes = Math.max(
						1,
						RATE_LIMIT_MINUTES - elapsedMinutes,
					);
					// biome-ignore lint/suspicious/noConsole: not sure a better place for this
					console.warn(
						`Rate limited magic link to ${email}. Try again in ${remainingMinutes} minutes.`,
					);
					return;
				}

				// Skip sending emails in E2E test mode
				const isE2ETest = process.env.E2E_TEST === "true" || process.env.PORT === "7342";
				// biome-ignore lint/suspicious/noConsole: E2E debugging
				console.log(`[sendMagicLink] isE2ETest=${isE2ETest}`);

				if (isE2ETest) {
					log(`[E2E TEST] Skipping email to ${email}. Magic link: ${url}`);
					await db
						.insertInto("magicLinkRequests")
						.values({ email, ipAddress: ipAddress.toString() })
						.execute();
					// biome-ignore lint/suspicious/noConsole: E2E debugging
					console.log(`[sendMagicLink] E2E mode - request saved, returning`);
					return;
				}

				// biome-ignore lint/suspicious/noConsole: E2E debugging
				console.log(`[sendMagicLink] Attempting to send email via Resend`);

				const sendResult = await resend.emails.send({
					from: '"Knowledge Gap Guide" <hello@transactional.knowledgegap.guide>',
					to: email,
					subject: "Your Knowledge Gap Guide Sign-in Link",
					text: generateMagicLinkEmailText(url),
					html: generateMagicLinkEmail(url),
				});

				// biome-ignore lint/suspicious/noConsole: E2E debugging
				console.log(`[sendMagicLink] Resend result:`, sendResult);

				if (sendResult.error) {
					logError(
						`Error sending magic link to ${email}: ${JSON.stringify(sendResult.error)}`,
					);
					notifyBugsnag(
						`Error sending magic link to ${email}: ${JSON.stringify(sendResult.error)}`,
					);
					// biome-ignore lint/suspicious/noConsole: E2E debugging
					console.log(`[sendMagicLink] Error occurred, returning without saving`);
					return;
				}

				// biome-ignore lint/suspicious/noConsole: E2E debugging
				console.log(`[sendMagicLink] Success - saving request to database`);

				await db
					.insertInto("magicLinkRequests")
					.values({ email, ipAddress: ipAddress.toString() })
					.execute();
			},
		}),
		emailOTP({
			async sendVerificationOTP({ email, otp, type }) {
				if (type !== "sign-in") return;
				const RATE_LIMIT_MINUTES = 5;
				const ipAddress = getRequestIP() || "unknown";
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
				if (lastRequests.length >= 5) {
					const elapsedMinutes = dayjs().diff(
						lastRequests[4].createdAt,
						"minute",
					);
					const remainingMinutes = Math.max(
						1,
						RATE_LIMIT_MINUTES - elapsedMinutes,
					);
					// biome-ignore lint/suspicious/noConsole: not sure a better place for this
					console.warn(
						`Rate limited OTP to ${email}. Try again in ${remainingMinutes} minutes.`,
					);
					return;
				}

				// Skip sending emails in E2E test mode
				const isE2ETest = process.env.E2E_TEST === "true" || process.env.PORT === "7342";
				if (isE2ETest) {
					log(`[E2E TEST] Skipping OTP email to ${email}. OTP: ${otp}`);
					await db
						.insertInto("magicLinkRequests")
						.values({ email, ipAddress: ipAddress.toString() })
						.execute();
					return;
				}

				const sendResult = await resend.emails.send({
					from: '"Knowledge Gap Guide" <hello@transactional.knowledgegap.guide>',
					to: email,
					subject: "Your Knowledge Gap Guide Sign-in Code",
					text: generateOtpEmailText(otp),
					html: generateOtpEmail(otp),
				});
				if (sendResult.error) {
					logError(
						`Error sending magic link to ${email}: ${JSON.stringify(sendResult.error)}`,
					);
					notifyBugsnag(
						`Error sending magic link to ${email}: ${JSON.stringify(sendResult.error)}`,
					);
					return;
				}
				await db
					.insertInto("magicLinkRequests")
					.values({ email, ipAddress: ipAddress.toString() })
					.execute();
			},
		}),
		reactStartCookies(),
	],
	trustedOrigins: [
		"aiteacher://",
		"http://localhost:7334",
		"exp://192.168.4.188:8081",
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
				},
			},
		},
		session: {
			create: {
				after: async (session) => {
					const stripeCustomerId = await db
						.selectFrom("users")
						.select("stripeCustomerId")
						.where("id", "=", session.userId)
						.executeTakeFirst()
						.then((r) => r?.stripeCustomerId);
					if (!stripeCustomerId) return;
					syncUserSubscriptions(session.userId, stripeCustomerId);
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
