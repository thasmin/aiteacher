import { Database } from "bun:sqlite";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/start";
import { deleteCookie, setCookie } from "@tanstack/start/server";
import { createSessionCookie } from "../lib/utils";

const login = createServerFn({
	method: "GET",
})
	.validator((d: string) => d)
	.handler(async ({ data: token }) => {
		const db = new Database("data/aiteacher.db", { strict: true });
		db.exec("PRAGMA journal_mode = WAL;");
		const userId = db
			.query<{ userId: number }, { token: string; expiration: number }>(
				"SELECT userId FROM loginTokens WHERE token = :token AND expires > :expiration",
			)
			.get({ token, expiration: Date.now() })?.userId;
		if (userId) {
			db.exec("DELETE FROM loginTokens WHERE token = ?", [token]);
			return createSessionCookie(userId);
		}
		deleteCookie("aitSession");
		return null;
	});

export const Route = createFileRoute("/magic/$code")({
	loader: async ({ params: { code } }) => {
		const session = await login({ data: code });
		if (session) {
			const { sessionId, sessionExpires } = session;
			// setCookie currently must be called from loader
			// https://github.com/TanStack/router/issues/3438
			setCookie("aitSession", sessionId, {
				path: "/",
				httpOnly: true,
				secure: process.env.NODE_ENV === "production",
				sameSite: "lax",
				expires: sessionExpires,
			});
		}
		throw redirect({ href: "/" });
	},
});
