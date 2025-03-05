import {
	ArcticFetchError,
	Google,
	UnexpectedErrorResponseBodyError,
	decodeIdToken,
	generateCodeVerifier,
	generateState,
} from "arctic";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
	deleteCookie,
	getCookie,
	setCookie,
} from "@tanstack/react-start/server";
import { createSessionCookie } from "../utils";
import { gunzipSync, sql } from "bun";

const envSchema = z.object({
	GOOGLE_CLIENT_ID: z.string(),
	GOOGLE_CLIENT_SECRET: z.string(),
	GOOGLE_CALLBACK_URL: z.string(),
});

export const getGoogleLoginUrl = createServerFn({ method: "GET" }).handler(
	async () => {
		const env = envSchema.safeParse(process.env);
		if (!env.success) {
			console.error(env.error);
			return null;
		}
		const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_CALLBACK_URL } =
			env.data;
		const google = new Google(
			GOOGLE_CLIENT_ID,
			GOOGLE_CLIENT_SECRET,
			GOOGLE_CALLBACK_URL,
		);
		const state = generateState();
		const codeVerifier = generateCodeVerifier();
		const scopes = ["openid", "profile", "email"];
		const url = google
			.createAuthorizationURL(state, codeVerifier, scopes)
			.toString();
		setCookie("aitGoogleCodeVerifier", codeVerifier, {
			path: "/",
			httpOnly: true,
			secure: process.env.NODE_ENV === "production",
			sameSite: "lax",
			expires: new Date(Date.now() + 1000 * 60 * 60 * 24 * 7),
		});
		return url;
	},
);

interface GoogleUser {
	email: string;
	name: string;
	picture: string;
	given_name: string;
	family_name: string;
}

const args = z.object({
	code: z.string(),
	state: z.string(),
});
export const googleCallback = createServerFn({ method: "GET" })
	.validator((data: unknown) => args.parse(data))
	.handler(async ({ data: { code, state } }) => {
		const env = envSchema.safeParse(process.env);
		if (!env.success) {
			console.error(env.error);
			return null;
		}
		const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_CALLBACK_URL } =
			env.data;
		const google = new Google(
			GOOGLE_CLIENT_ID,
			GOOGLE_CLIENT_SECRET,
			GOOGLE_CALLBACK_URL,
		);

		try {
			const codeVerifier = getCookie("aitGoogleCodeVerifier");
			if (!codeVerifier) {
				console.error("No codeVerifier cookie found");
				return null;
			}
			const tokens = await google.validateAuthorizationCode(code, codeVerifier);
			deleteCookie("aitGoogleCodeVerifier");
			const accessToken = tokens.accessToken();
			const accessTokenExpiresAt = tokens.accessTokenExpiresAt();
			// refresh token only available if offline scope is requested
			const refreshTokenExpiresIn =
				"refresh_token_expires_in" in tokens.data &&
				typeof tokens.data.refresh_token_expires_in === "number"
					? tokens.data.refresh_token_expires_in
					: null;
			const idToken = tokens.idToken();
			const gUser = decodeIdToken(idToken) as GoogleUser;

			/*
			const response = await fetch(
				"https://openidconnect.googleapis.com/v1/userinfo",
				{ headers: { Authorization: `Bearer ${accessToken}` } },
			);
			const user = await response.json();
			console.log("user", user);
      */

			const users =
				await sql`SELECT id, last_chapter_id FROM users WHERE email = ${gUser.email}`;
			const lastChapterId = users[0]?.last_chapter_id ?? 1;
			let userId = users[0]?.id;
			if (!userId) {
				userId = await sql`
					INSERT INTO users(name, email, last_chapter_id)
					VALUES(${gUser.name}, ${gUser.email}, ${lastChapterId}) RETURNING id
					`.then((result) => result[0].id);
			}

			console.log(
				userId,
				"facebook",
				accessToken,
				accessTokenExpiresAt.toISOString(),
				gUser.picture,
			);
			await sql`
				INSERT INTO oauth(user_id, provider, access_token, expires, picture)
				VALUES(
					${userId},
					'google',
					${accessToken},
					${accessTokenExpiresAt.toISOString()}::timestamptz,
					${gUser.picture}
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
