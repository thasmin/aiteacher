import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { facebookCallback } from "../../lib/auth/facebook";
import { setCookie } from "vinxi/http";

const qsSchema = z.object({ code: z.string(), state: z.string() });
export const Route = createFileRoute("/auth/fbcallback")({
	validateSearch: (qs) => qsSchema.parse(qs),
	loaderDeps: (opts) => opts.search,
	loader: async ({ deps: { code, state } }) => {
		const session = await facebookCallback({ data: { code, state } });
		if (session)
			setCookie("aitSession", session.sessionId, {
				path: "/",
				httpOnly: true,
				secure: process.env.NODE_ENV === "production",
				sameSite: "lax",
				expires: session.sessionExpires,
			});
		throw redirect({ href: "/" });
	},
});
