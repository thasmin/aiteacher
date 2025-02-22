import { Database } from "bun:sqlite";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { loadTitle } from "../lib/serverFns";
import Layout from "../components/Layout";
import AnswerQuestion from "../components/AnswerQuestion";
import { createServerFn } from "@tanstack/start";
import { z } from "zod";
import { answerQueryOptions, titleQueryOptions } from "../lib/queries";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Suspense } from "react";

const qsSchema = z.object({ answerId: z.number() });
export const Route = createFileRoute("/feedback")({
	component: RouteComponent,
	validateSearch: (qs) => qsSchema.parse(qs),
	loaderDeps: (opts) => opts.search,
	loader: async ({ context: { queryClient, session }, deps: { answerId } }) => {
		if (!session) throw redirect({ href: "/login" });
		queryClient.ensureQueryData(titleQueryOptions(session.chapterId));
		queryClient.ensureQueryData(answerQueryOptions(answerId));
	},
});

function RouteComponent() {
	const { session } = Route.parentRoute.useLoaderData();
	const titleQuery = useSuspenseQuery(titleQueryOptions(session?.chapterId));
	const { answerId } = Route.useSearch();
	const answerQuery = useSuspenseQuery(answerQueryOptions(answerId));
	return (
		<Layout>
			<Suspense fallback={<div>Loading...</div>}>
				<h1>
					{titleQuery.data?.titleName} by {titleQuery.data?.author}
				</h1>
				<h2>
					Chapter {titleQuery.data?.chapterNum}: {titleQuery.data?.chapterName}
				</h2>
			</Suspense>
			<div>Learning Objective: {answerQuery.data?.loName}</div>
			<div>Question: {answerQuery.data?.questionText}</div>
			{answerQuery.data && <AnswerQuestion answer={answerQuery.data} />}
		</Layout>
	);
}
