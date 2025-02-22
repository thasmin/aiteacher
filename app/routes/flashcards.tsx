import {
	createFileRoute,
	Link,
	redirect,
	useSearch,
} from "@tanstack/react-router";
import { z } from "zod";
import Layout from "../components/Layout";
import { flashcardsQueryOptions, titleQueryOptions } from "../lib/queries";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Suspense } from "react";

const qsSchema = z.object({ answerId: z.number() });

export const Route = createFileRoute("/flashcards")({
	component: RouteComponent,
	validateSearch: (qs) => qsSchema.parse(qs),
	loaderDeps: (opts) => opts.search,
	loader: async ({ context: { queryClient, session }, deps: { answerId } }) => {
		if (!session) throw redirect({ href: "/login" });
		queryClient.ensureQueryData(titleQueryOptions(session.chapterId));
		queryClient.ensureQueryData(flashcardsQueryOptions(answerId));
		return { session };
	},
});

function RouteComponent() {
	const state = Route.useLoaderData();
	const titleQuery = useSuspenseQuery(
		titleQueryOptions(state.session.chapterId),
	);
	const search = useSearch({ from: "/flashcards" });
	const flashcardsQuery = useSuspenseQuery(
		flashcardsQueryOptions(search.answerId),
	);

	return (
		<Layout>
			<Suspense fallback={<div>Loading...</div>}>
				<h1>
					{titleQuery.data?.titleName} by {titleQuery.data?.author}
				</h1>
				<h2>
					{titleQuery.data?.chapterNum}: {titleQuery.data?.chapterName}
				</h2>
			</Suspense>
			<Suspense fallback={<div>Loading...</div>}>
				<div>Learning Objective: {flashcardsQuery.data?.answer.loName}</div>
				<div>Question: {flashcardsQuery.data?.answer.questionText}</div>
				<div>Your Answer: {flashcardsQuery.data?.answer.answerText}</div>
				<div className="flex flex-wrap gap-4">
					{flashcardsQuery.data?.flashcards.map((f) => (
						<div
							key={f.front}
							className="w-72 h-72 flip text-center group perspective-distant"
						>
							<div className="border rounded h-full w-full transition-transform duration-500 ease-in-out transform-3d group-hover:rotate-y-180">
								<div className="absolute w-full h-full backface-hidden bg-amber-200 flex items-center justify-center p-2">
									Front: {f.front}
								</div>
								<div className="absolute w-full h-full backface-hidden rotate-y-180 bg-blue-200 flex items-center justify-center p-2">
									Back: {f.back}
								</div>
							</div>
						</div>
					))}
				</div>
				{flashcardsQuery.data?.answer.loId && (
					<div className="mt-3">
						<Link
							to="/new-question"
							search={{ loId: flashcardsQuery.data.answer.loId }}
							className="border rounded p-1"
						>
							I'm ready for another quiz
						</Link>
					</div>
				)}
			</Suspense>
		</Layout>
	);
}
