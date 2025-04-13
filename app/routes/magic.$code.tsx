import { createFileRoute, redirect } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { deleteCookie, setCookie } from "@tanstack/react-start/server";
import { sql } from "bun";
import { createSessionCookie } from "../lib/utils";

const login = createIsomorphicFn().server(async ({ data: token }) => {
	const users = await sql`
			SELECT user_id, last_chapter_id
			FROM login_tokens lt JOIN users u ON lt.user_id = u.id
			WHERE token = ${token} AND expires > now()`;
	if (users[0]) {
		await sql`DELETE FROM login_tokens WHERE token = ${token}`;
		const { sessionId, sessionExpires } = await createSessionCookie(
			users[0].user_id,
			users[0].last_chapter_id,
		);
		console.log("sessionId", sessionId);
		setCookie("aitSession", sessionId, {
			path: "/",
			httpOnly: true,
			secure: process.env.NODE_ENV === "production",
			sameSite: "lax",
			expires: sessionExpires,
		});
		throw redirect({ href: "/" });
	}
	deleteCookie("aitSession");
	throw redirect({ href: "/" });
});

export const Route = createFileRoute("/magic/$code")({
	loader: async ({ params: { code } }) => {
		await login({ data: code });
	},
});
