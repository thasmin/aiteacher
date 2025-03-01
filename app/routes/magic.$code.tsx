import { createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/start";
import { deleteCookie, setCookie } from "@tanstack/start/server";
import { createSessionCookie } from "../lib/utils";
import { sql } from "bun";

const login = createServerFn({
	method: "GET",
})
	.validator((d: string) => d)
	.handler(async ({ data: token }) => {
		const users =
			await sql`SELECT userId, lastChapterId FROM loginTokens lt JOIN users u ON lt.userId = u.id WHERE token = ${token} AND expires > ${Date.now()}`;
		if (users[0]) {
			await sql`DELETE FROM loginTokens WHERE token = ${token}`;
			return await createSessionCookie(users[0].userId, users[0].lastChapterId);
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
