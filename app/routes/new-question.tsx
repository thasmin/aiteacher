import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod";
import getQuestion from "../lib/openai/getQuestion";

const qsSchema = z.object({ loId: z.number() });
export const Route = createFileRoute("/new-question")({
	validateSearch: (qs) => qsSchema.parse(qs),
	loaderDeps: (opts) => opts.search,
	loader: async ({ deps: { loId } }) => {
		await getQuestion(loId);
		throw redirect({ href: `/ask-question?loId=${loId}` });
	},
});
