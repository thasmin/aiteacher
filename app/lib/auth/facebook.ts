import { createServerFn } from "@tanstack/react-start";
import {
	ArcticFetchError,
	Facebook,
	generateState,
	UnexpectedErrorResponseBodyError,
} from "arctic";
import { z } from "zod";
import { createSessionCookie } from "../utils";
import { setCookie } from "@tanstack/react-start/server";
import { sql } from "bun";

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
			const fbUser = (await response.json()) as FBUser;

			const users =
				await sql`SELECT id, last_chapter_id FROM users WHERE email = ${fbUser.email}`;
			const lastChapterId = users[0]?.last_chapter_id ?? 1;
			let userId = users[0]?.id;
			if (!userId) {
				userId = await sql`
						INSERT INTO users(name, email, last_chapter_id)
						VALUES(${fbUser.name}, ${fbUser.email}, ${lastChapterId}) RETURNING id
					`.then((result) => result[0].id);
			}
			await sql`
				INSERT INTO oauth(user_id, provider, access_token, expires, picture)
				VALUES(
					${userId},
					'facebook',
					${accessToken},
					${accessTokenExpiresAt.toISOString()}::timestamptz,
					${fbUser.picture.data.url}
				)
			`;
			const session = await createSessionCookie(userId, lastChapterId);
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
