import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { facebookCallback } from "../../lib/auth/facebook";

const qsSchema = z.object({ code: z.string(), state: z.string() });
export const Route = createFileRoute("/auth/fbcallback")({
	validateSearch: (qs) => qsSchema.parse(qs),
	loaderDeps: (opts) => opts.search,
	loader: async ({ deps: { code, state } }) => {
		await facebookCallback({ data: { code, state } });
		throw redirect({ href: "/" });
	},
});
