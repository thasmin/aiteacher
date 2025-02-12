import * as arctic from "arctic";
import type { APIRoute } from "astro";
import { Database } from "bun:sqlite";
import { randomUUID } from "node:crypto";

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

export const GET: APIRoute = async (context) => {
	const { FACEBOOK_APP_ID, FACEBOOK_APP_SECRET, ARCTIC_CALLBACK_URL } =
		process.env;
	if (!FACEBOOK_APP_ID || !FACEBOOK_APP_SECRET || !ARCTIC_CALLBACK_URL) {
		console.error("Missing environment variables");
		return new Response("Missing environment variables", { status: 500 });
	}
	const facebook = new arctic.Facebook(
		FACEBOOK_APP_ID,
		FACEBOOK_APP_SECRET,
		ARCTIC_CALLBACK_URL,
	);

	const url = new URL(context.request.url);
	const code = url.searchParams.get("code");
	if (!code) {
		console.error("No code provided");
		return new Response("No code provided", { status: 400 });
	}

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
				.run({ name: user.name, email: user.email }).lastInsertRowid as number;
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

		const sessionId = randomUUID();
		const sessionExpires = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7);
		db.exec(
			"INSERT INTO sessions(userId, sessionId, expires) VALUES(?, ?, ?)",
			[userId, sessionId, sessionExpires.toISOString()],
		);
		context.cookies.set("aitSession", sessionId, {
			path: "/",
			httpOnly: true,
			secure: process.env.NODE_ENV === "production",
			sameSite: "lax",
			expires: sessionExpires,
		});
	} catch (e) {
		console.error(e);
		if (e instanceof arctic.UnexpectedErrorResponseBodyError) {
			// Invalid authorization code, credentials, or redirect URI
			const responseBody = e.data;
			console.error(responseBody);
		}
		if (e instanceof arctic.ArcticFetchError) {
			// Failed to call `fetch()`
			const cause = e.cause;
			console.error(cause);
		}
		// Parse error
	}

	return context.redirect("/");
};
