import { createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { deleteCookie, setCookie } from "@tanstack/react-start/server";
import { createSessionCookie } from "../lib/utils";
import { sql } from "bun";

const login = createServerFn({
	method: "GET",
})
	.validator((d: string) => d)
	.handler(async ({ data: token }) => {
		const users = await sql`
			SELECT user_id, last_chapter_id
			FROM login_tokens lt JOIN users u ON lt.user_id = u.id
			WHERE token = ${token} AND expires > ${Date.now()}`;
		if (users[0]) {
			await sql`DELETE FROM login_tokens WHERE token = ${token}`;
			return await createSessionCookie(
				users[0].user_id,
				users[0].last_chapter_id,
			);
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
