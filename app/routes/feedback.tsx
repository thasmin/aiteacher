import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { marked } from "marked";
import { Suspense } from "react";
import { z } from "zod";
import AnswerQuestion from "../components/AnswerQuestion";
import Layout from "../components/Layout";
import { titleQueryOptions } from "../lib/queries";
import loadLOAnswers from "../lib/serverFns/loadLOAnswers";

const qsSchema = z.object({ loId: z.number() });
export const Route = createFileRoute("/feedback")({
	component: RouteComponent,
	validateSearch: (qs) => qsSchema.parse(qs),
	loaderDeps: (opts) => opts.search,
	loader: async ({ context: { queryClient, session }, deps: { loId } }) => {
		if (!session) throw redirect({ href: "/login" });
		await Promise.all([
			queryClient.ensureQueryData(titleQueryOptions(session.chapterId)),
			queryClient.ensureQueryData(loAnswersQueryOptions(loId)),
		]);
	},
});

export const loAnswersQueryOptions = (loId: number) => ({
	queryKey: ["lo", loId, "questions"],
	queryFn: () => loadLOAnswers({ data: { loId } }),
});

function RouteComponent() {
	const { session } = Route.parentRoute.useLoaderData();
	const titleQuery = useSuspenseQuery(titleQueryOptions(session?.chapterId));
	const { loId } = Route.useSearch();
	const loQuery = useSuspenseQuery(loAnswersQueryOptions(loId));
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

			<div className="flex flex-wrap">
				{loQuery.data.questions.map((q) => (
					<AnswerQuestion
						key={q.id}
						answer={{
							type: q.type,
							questionText: q.text,
							answerText: q.answerText,
							score: q.score,
							feedback: q.feedback,
						}}
					/>
				))}
			</div>

			<h2 className="mt-2 text-2xl">Lesson</h2>
			<div>
				{/*
				<Link
					to="/flashcards"
					search={{ answerId: answer.answerId }}
					className="border rounded p-1"
				>
					View Flashcards
				</Link>
				*/}
			</div>

			{loQuery.data.lo.lesson && (
				<div
					className="prose"
					dangerouslySetInnerHTML={{
						__html: `Lesson: ${marked(loQuery.data.lo.lesson ?? "")}`,
					}}
				/>
			)}
		</Layout>
	);
}
