import { createFileRoute, redirect } from "@tanstack/react-router";
import Layout from "../components/Layout";
import { answerQuestion, loadLO } from "../lib/serverFns";
import { z } from "zod";
import AskQuestion from "../components/AskQuestion";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { loQueryOptions, titleQueryOptions } from "../lib/queries";
import { Suspense } from "react";
import { useServerFn } from "@tanstack/start";

const qsSchema = z.object({ loId: z.number() });
export const Route = createFileRoute("/ask-question")({
	component: RouteComponent,
	validateSearch: (qs) => qsSchema.parse(qs),
	loaderDeps: (opts) => opts.search,
	loader: async ({ context: { queryClient, session }, deps: { loId } }) => {
		if (!session) throw redirect({ href: "/login" });
		queryClient.ensureQueryData(titleQueryOptions(session.chapterId));
		queryClient.ensureQueryData(loQueryOptions(loId));
		return { session, loId };
	},
});

function RouteComponent() {
	const state = Route.useLoaderData();
	const titleQuery = useSuspenseQuery(
		titleQueryOptions(state.session.chapterId),
	);
	const loQuery = useSuspenseQuery(loQueryOptions(state.loId));

	return (
		<Layout>
			<Suspense fallback={<div>Loading...</div>}>
				<h1>
					{titleQuery.data?.titleName} by {titleQuery.data?.author}
				</h1>
				<h2>
					Learning Objectives for Chapter {titleQuery.data?.chapterNum}:{" "}
					{titleQuery.data?.chapterName}
				</h2>
			</Suspense>
			<Suspense fallback={<div>Loading...</div>}>
				{loQuery.data.lo && loQuery.data.question && (
					<AskQuestion lo={loQuery.data.lo} question={loQuery.data.question} />
				)}
			</Suspense>
		</Layout>
	);
}
