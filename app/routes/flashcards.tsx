import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/start";
import { z } from "zod";
import { loadTitle } from "../lib/serverFns";
import getFlashcards from "../lib/openai/getFlashcards";
import Layout from "../components/Layout";

const qsSchema = z.object({ answerId: z.number() });

const loadFlashcards = createServerFn({ method: "GET" })
	.validator((data: number) => data)
	.handler(async ({ data: answerId }) => getFlashcards(answerId));

export const Route = createFileRoute("/flashcards")({
	component: RouteComponent,
	validateSearch: (qs) => qsSchema.parse(qs),
	loaderDeps: (opts) => opts.search,
	loader: async ({ context: { user }, deps: { answerId } }) => {
		const chapterId = 1;
		if (!user) throw redirect({ href: "/login" });
		const [title, flashcardResult] = await Promise.all([
			loadTitle({ data: chapterId }),
			loadFlashcards({ data: answerId }),
		]);
		if (!title || !flashcardResult) {
			console.error("Title or flashcards not found");
			throw redirect({ href: "/" });
		}
		return {
			user,
			title,
			answer: flashcardResult.answer,
			flashcards: flashcardResult.flashcards,
		};
	},
});

function RouteComponent() {
	const state = Route.useLoaderData();

	return (
		<Layout user={state.user}>
			<h1>
				{state.title.titleName} by {state.title.author}
			</h1>
			<h2>
				Chapter {state.title.chapterNum}: {state.title.chapterName}
			</h2>
			<div>Learning Objective: {state.answer.loName}</div>
			<div>Question: {state.answer.questionText}</div>
			<div>Your Answer: {state.answer.answerText}</div>
			<div className="flex flex-wrap gap-4">
				{state.flashcards.map((f) => (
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
			<div className="mt-3">
				<Link
					to="/new-question"
					search={{ loId: state.answer.loId }}
					className="border rounded p-1"
				>
					I'm ready for another quiz
				</Link>
			</div>
		</Layout>
	);
}
