import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { googleCallback } from "../../lib/auth/google";

const qsSchema = z.object({ code: z.string(), state: z.string() });
export const Route = createFileRoute("/auth/googlecallback")({
	validateSearch: (qs) => qsSchema.parse(qs),
	loaderDeps: (opts) => opts.search,
	loader: async ({ deps: { code, state } }) => {
		await googleCallback({ data: { code, state } });
		throw redirect({ href: "/" });
	},
});
