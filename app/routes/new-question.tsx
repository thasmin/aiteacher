import { createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import getQuestion from "../lib/openai/getQuestion";

const loadQuestion = createServerFn({ method: "GET" })
	.validator((data: number) => data)
	.handler(async ({ data: loId }) => {
		await getQuestion(loId);
	});

const qsSchema = z.object({ loId: z.number() });
export const Route = createFileRoute("/new-question")({
	validateSearch: (qs) => qsSchema.parse(qs),
	loaderDeps: (opts) => opts.search,
	loader: async ({ deps: { loId } }) => {
		await loadQuestion({ data: loId });
		throw redirect({ href: `/ask-question?loId=${loId}` });
	},
});
