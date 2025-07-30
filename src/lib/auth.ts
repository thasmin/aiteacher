import { expo } from "@better-auth/expo";
import { getHeaders, getRequestIP } from "@tanstack/react-start/server";
import { betterAuth } from "better-auth";
import { anonymous, emailOTP, magicLink } from "better-auth/plugins";
import { reactStartCookies } from "better-auth/react-start";
import dayjs from "dayjs";
import nodemailer from "nodemailer";
import type SMTPConnection from "nodemailer/lib/smtp-connection";
import db, { dialect } from "./db/db";
import {
	generateMagicLinkEmail,
	generateMagicLinkEmailText,
	generateOtpEmail,
	generateOtpEmailText,
} from "./emailTemplates";
import { syncUserSubscriptions } from "./stripe";

const transporter = nodemailer.createTransport({
	host: process.env.SMTP_HOST,
	port: process.env.SMTP_PORT,
	auth: {
		user: process.env.SMTP_USER,
		pass: process.env.SMTP_PASS,
	},
} as SMTPConnection.Options);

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
				const RATE_LIMIT_MINUTES = 5;
				const ipAddress = getRequestIP() || "unknown";
				const lastRequest = await db
					.selectFrom("magicLinkRequests")
					.select(["id", "createdAt"])
					.where("email", "=", email)
					.where(
						"createdAt",
						">",
						dayjs().subtract(RATE_LIMIT_MINUTES, "minute").toDate(),
					)
					.orderBy("createdAt", "desc")
					.limit(1)
					.executeTakeFirst();
				if (lastRequest) {
					const elapsedMinutes = dayjs().diff(lastRequest.createdAt, "minute");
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
				await transporter.sendMail({
					from: '"Knowledge Gap Guide" <dan@axelby.com>',
					to: email,
					subject: "Your Knowledge Gap Guide Sign-in Link",
					text: generateMagicLinkEmailText(url),
					html: generateMagicLinkEmail(url),
				});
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
				const lastRequest = await db
					.selectFrom("magicLinkRequests")
					.select(["id", "createdAt"])
					.where("email", "=", email)
					.where(
						"createdAt",
						">",
						dayjs().subtract(RATE_LIMIT_MINUTES, "minute").toDate(),
					)
					.orderBy("createdAt", "desc")
					.limit(1)
					.executeTakeFirst();
				if (lastRequest) {
					const elapsedMinutes = dayjs().diff(lastRequest.createdAt, "minute");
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
				await transporter.sendMail({
					from: '"Knowledge Gap Guide" <dan@axelby.com>',
					to: email,
					subject: "Your Knowledge Gap Guide Sign-in Code",
					text: generateOtpEmailText(otp),
					html: generateOtpEmail(otp),
				});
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
	const headers = getHeaders() as unknown as Headers;
	return toUser(await auth.api.getSession({ headers }));
};
