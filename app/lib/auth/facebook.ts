import { createServerFn } from "@tanstack/start";
import {
	ArcticFetchError,
	Facebook,
	generateState,
	UnexpectedErrorResponseBodyError,
} from "arctic";
import { Database } from "bun:sqlite";
import { z } from "zod";
import { createSessionCookie } from "../utils";
import { setCookie } from "@tanstack/start/server";

const envSchema = z.object({
	FACEBOOK_APP_ID: z.string(),
	FACEBOOK_APP_SECRET: z.string(),
	FACEBOOK_CALLBACK_URL: z.string(),
});

export const getFacebookLoginUrl = createServerFn({ method: "GET" }).handler(
	async () => {
		const env = envSchema.safeParse(process.env);
		if (!env.success) {
			console.error(env.error);
			return null;
		}
		const { FACEBOOK_APP_ID, FACEBOOK_APP_SECRET, FACEBOOK_CALLBACK_URL } =
			env.data;
		const facebook = new Facebook(
			FACEBOOK_APP_ID,
			FACEBOOK_APP_SECRET,
			FACEBOOK_CALLBACK_URL,
		);
		const state = generateState();
		const scopes = ["public_profile", "email"];
		return facebook.createAuthorizationURL(state, scopes).toString();
	},
);

interface FBUser {
	id: string;
	name: string;
	email: string;
	picture: {
		data: {
			height: number;
			is_silhouette: boolean;
			url: string;
			width: number;
		};
	};
}

const args = z.object({
	code: z.string(),
	state: z.string(),
});
export const facebookCallback = createServerFn({ method: "GET" })
	.validator((data: unknown) => args.parse(data))
	.handler(async ({ data: { code, state } }) => {
		const env = envSchema.safeParse(process.env);
		if (!env.success) {
			console.error(env.error);
			return null;
		}
		const { FACEBOOK_APP_ID, FACEBOOK_APP_SECRET, FACEBOOK_CALLBACK_URL } =
			env.data;
		const facebook = new Facebook(
			FACEBOOK_APP_ID,
			FACEBOOK_APP_SECRET,
			FACEBOOK_CALLBACK_URL,
		);

		try {
			const tokens = await facebook.validateAuthorizationCode(code);
			const accessToken = tokens.accessToken();
			const accessTokenExpiresAt = tokens.accessTokenExpiresAt();

			const searchParams = new URLSearchParams();
			searchParams.set("access_token", accessToken);
			searchParams.set("fields", ["id", "name", "picture", "email"].join(","));
			const response = await fetch(
				`https://graph.facebook.com/me?${searchParams.toString()}`,
			);
			const user = (await response.json()) as FBUser;

			const db = new Database("data/aiteacher.db", { strict: true });
			db.exec("PRAGMA journal_mode = WAL;");
			let userId = db
				.query<{ rowid: number }, { email: string }>(
					"SELECT rowid FROM users WHERE email = :email",
				)
				.get({ email: user.email })?.rowid;
			if (!userId)
				userId = db
					.prepare("INSERT INTO users(name, email) VALUES(:name, :email)")
					.run({ name: user.name, email: user.email })
					.lastInsertRowid as number;
			db.transaction((userId) => {
				db.exec(
					"INSERT INTO oauth(userId, provider, accessToken, expires, picture) VALUES(?, ?, ?, ?, ?)",
					[
						userId,
						"facebook",
						accessToken,
						accessTokenExpiresAt.toISOString(),
						user.picture.data.url,
					],
				);
			})(userId);
			const session = createSessionCookie(userId);
			if (session)
				setCookie("aitSession", session.sessionId, {
					path: "/",
					httpOnly: true,
					secure: process.env.NODE_ENV === "production",
					sameSite: "lax",
					expires: session.sessionExpires,
				});
		} catch (e) {
			console.error(e);
			if (e instanceof UnexpectedErrorResponseBodyError) {
				// Invalid authorization code, credentials, or redirect URI
				const responseBody = e.data;
				console.error(responseBody);
			}
			if (e instanceof ArcticFetchError) {
				// Failed to call `fetch()`
				const cause = e.cause;
				console.error(cause);
			}
			// Parse error
		}
	});
