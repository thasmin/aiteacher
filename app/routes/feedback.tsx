import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { Suspense } from "react";
import { z } from "zod";
import AnswerQuestion from "../components/AnswerQuestion";
import Layout from "../components/Layout";
import { loQuestionsQueryOptions, titleQueryOptions } from "../lib/queries";

const qsSchema = z.object({ loId: z.number() });
export const Route = createFileRoute("/feedback")({
	component: RouteComponent,
	validateSearch: (qs) => qsSchema.parse(qs),
	loaderDeps: (opts) => opts.search,
	loader: async ({ context: { queryClient, session }, deps: { loId } }) => {
		if (!session) throw redirect({ href: "/login" });
		queryClient.ensureQueryData(titleQueryOptions(session.chapterId));
		queryClient.ensureQueryData(loQuestionsQueryOptions(loId));
	},
});

function RouteComponent() {
	const { session } = Route.parentRoute.useLoaderData();
	const titleQuery = useSuspenseQuery(titleQueryOptions(session?.chapterId));
	const { loId } = Route.useSearch();
	const loQuery = useSuspenseQuery(loQuestionsQueryOptions(loId));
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
			<div>Learning Objective: {loQuery.data?.lo?.name}</div>
			{loQuery.data.questions.map((q) => (
				<div key={q.id}>
					<div>Question: {q.text}</div>
					{<AnswerQuestion answer={q} />}
				</div>
			))}
		</Layout>
	);
}
