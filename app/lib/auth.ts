import { getHeaders } from "@tanstack/react-start/server";
import { betterAuth } from "better-auth";
import { magicLink } from "better-auth/plugins";
import { reactStartCookies } from "better-auth/react-start";
import { sql } from "bun";
import { PostgresDialect } from "kysely";
import nodemailer from "nodemailer";
import type SMTPConnection from "nodemailer/lib/smtp-connection";
import { Pool } from "pg";
import { isUserSubscribed, syncUserSubscriptions } from "./stripe";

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
	appName: "AI Teacher",
	database: {
		type: "postgres",
		dialect: new PostgresDialect({
			pool: new Pool({ connectionString: process.env.POSTGRES_URL }),
		}),
	},
	session: {
		modelName: "sessions",
		additionalFields: {
			title_id: { type: "number", required: false },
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
			last_title_id: { type: "number", required: false },
		},
	},
	plugins: [
		magicLink({
			sendMagicLink: async ({ email, url, token }) => {
				await transporter.sendMail({
					from: '"AI Teacher" <dan@axelby.com>',
					to: email,
					subject: "Your AI Teacher Sign-in Link",
					text: `Click here to sign in: ${url}. Token: ${token}`,
					html: `<p><a href="${url}">Click here to sign in</a><p><p>Token: ${token}</p>`,
				});
			},
		}),
		reactStartCookies(),
	],
	socialProviders: {
		google,
		facebook,
	},
	databaseHooks: {
		session: {
			create: {
				after: async (session) => {
					const user: { stripe_customer_id: string | null }[] =
						await sql`SELECT stripe_customer_id FROM users WHERE id = ${session.userId}`;
					if (!user[0]?.stripe_customer_id) return;
					syncUserSubscriptions(session.userId, user[0].stripe_customer_id);
				},
			},
		},
	},
});

const toUser = async (
	session: Awaited<ReturnType<typeof auth.api.getSession>>,
) => {
	if (!session) return null;
	return {
		id: session.session.id,
		userId: session.user.id,
		name: session.user.name,
		isSubscribed: await isUserSubscribed(session.user.id),
		stripeCustomerId: session.user.stripe_customer_id,
		role: session.user.role,
		titleId: session.session.title_id ?? undefined,
	};
};

export const getSession = async () => {
	const headers = getHeaders() as unknown as Headers;
	return toUser(await auth.api.getSession({ headers }));
};

export const getUserId = () => getSession().then((session) => session?.userId);
