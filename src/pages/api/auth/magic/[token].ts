import type { APIRoute } from "astro";
import { Database } from "bun:sqlite";
import { createSessionCookie } from "../../../../lib/utils";

export const GET: APIRoute = async (context) => {
	const { token } = context.params;
	if (!token || token.length === 0) {
		return new Response("Token is required", { status: 400 });
	}
	const db = new Database("data/aiteacher.db", { strict: true });
	db.exec("PRAGMA journal_mode = WAL;");
	const userId = db
		.query<{ userId: number }, { token: string; expiration: number }>(
			"SELECT userId FROM loginTokens WHERE token = :token AND expires > :expiration",
		)
		.get({ token, expiration: Date.now() })?.userId;
	if (!userId) {
		context.cookies.delete("aitSession");
		return context.redirect("/");
	}

	db.exec("DELETE FROM loginTokens WHERE token = ?", [token]);
	createSessionCookie(context, userId);
	return context.redirect("/");
};
