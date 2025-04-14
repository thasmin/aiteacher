import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { sql } from "bun";
import { marked } from "marked";
import { Suspense, useState } from "react";
import { z } from "zod";
import AskQuestion from "../components/AskQuestion";
import Layout from "../components/Layout";
import getQuestions from "../lib/openai/getQuestion";
import { loQueryOptions, titleQueryOptions } from "../lib/queries";
import answerQuestions from "../lib/serverFns/answerQuestions";
import { getSession } from "../lib/utils";

interface LOData {
	id: number;
	name: string;
	description: string;
	initial_lesson: string;
}

interface LOQuestion {
	question_id: number | null;
	question_text: string;
	type: "short_answer" | "multiple_choice";
	options: string[] | null;
	correct_option: number | null;
	answer_id: number | null;
	answer_text: string | null;
	selected_option: number | null;
	is_correct: boolean | null;
	score: number | null;
	feedback: string | null;
}
export const loadLOQuestions = createServerFn({ method: "GET" })
	.validator((data: { loId: number }) => data.loId)
	.handler(async ({ data: loId }) => {
		const session = await getSession(getCookie("aitSession"));
		if (!session) throw new Error("No session found");

		const loRows: LOData = await sql`
			SELECT lo.id, lo.name, lo.description, initial_lesson FROM learning_objectives lo WHERE lo.id = ${loId}`;

		const data: LOQuestion[] = await sql`
			WITH eval AS (SELECT MAX(id) id FROM evaluations WHERE lo_id = ${loId} AND user_id = ${session.userId})
			SELECT 
				q.id question_id, q.text question_text, q.type, q.options, q.correct_option,
				a.id answer_id, a.answer_text, a.selected_option, a.is_correct, a.score, a.feedback
			FROM questions q
			JOIN evaluations e on q.eval_id = e.id AND e.id IN (SELECT id FROM eval)
			LEFT JOIN answers a ON q.id = a.question_id
			ORDER BY q.id ASC;
		`;

		if (!data[0])
			throw new Error("loadLOQuestions: Learning objective not found");
		const lo = {
			id: loRows[0].id,
			name: loRows[0].name,
			description: loRows[0].description,
			initialLesson: loRows[0].initial_lesson,
		};
		const questions = data[0].question_id
			? data.map((d) => ({
					id: d.question_id ?? -1,
					text: d.question_text,
					type: d.type,
					options: d.options,
					correctOption: d.correct_option,
					answerId: d.answer_id,
					answerText:
						d.type === "short_answer"
							? d.answer_text
							: d.options?.[d.selected_option ?? 0],
					selectedOption: d.selected_option,
					isCorrect: d.is_correct,
					score: d.score,
					feedback: d.feedback,
				}))
			: (await getQuestions(loId)).map((q) => ({
					...q,
					answerId: null,
					answerText: null,
					selectedOption: null,
					isCorrect: null,
					score: null,
					feedback: null,
				}));
		return { questions, lo };
	});

const loQuestionsQueryOptions = (loId: number) => ({
	queryKey: ["lo", loId, "questions"],
	queryFn: () => loadLOQuestions({ data: { loId } }),
});

const qsSchema = z.object({ loId: z.number() });
export const Route = createFileRoute("/ask-question")({
	component: RouteComponent,
	validateSearch: (qs) => qsSchema.parse(qs),
	loaderDeps: (opts) => opts.search,
	loader: async ({ context: { queryClient, session }, deps: { loId } }) => {
		if (!session) throw redirect({ href: "/login" });
		await Promise.all([
			queryClient.ensureQueryData(titleQueryOptions(session.chapterId)),
			queryClient.ensureQueryData(loQueryOptions(loId)),
		]);
	},
});

function RouteComponent() {
	const { session } = Route.parentRoute.useLoaderData();
	const titleQuery = useSuspenseQuery(titleQueryOptions(session?.chapterId));
	const { loId } = Route.useSearch();
	const loQuery = useSuspenseQuery(loQuestionsQueryOptions(loId));

	const [answers, setAnswers] = useState<string[]>([]);

	const router = useRouter();
	const answerMutation = useMutation({
		mutationFn: useServerFn(answerQuestions),
		onSuccess: () => router.navigate({ to: "/feedback", search: { loId } }),
	});
	const handleCheckAnswers = async () => {
		answerMutation.mutate({
			data: answers.map((answer, index) => ({
				questionId: loQuery.data.questions[index].id,
				answer,
			})),
		});
	};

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

			{loQuery.data.lo && (
				<>
					<div>Your Lesson:</div>
					<div
						className="prose border-y my-2 p-1"
						dangerouslySetInnerHTML={{
							__html: marked(loQuery.data.lo.initialLesson) as string,
						}}
					/>
					<p>Here's your question to learn about {loQuery.data.lo.name}:</p>
				</>
			)}
			<Suspense fallback={<div>Loading...</div>}>
				{loQuery.data.questions.map((q, index) => (
					<AskQuestion
						key={q.id}
						question={q}
						answer={answers[index]}
						onAnswer={(a) => {
							const update = [...answers];
							update[index] = a;
							setAnswers(update);
						}}
					/>
				))}
			</Suspense>

			<button
				type="button"
				className="rounded border bg-blue-500 text-white py-1 px-3 mt-2 hover:bg-blue-600"
				onClick={handleCheckAnswers}
			>
				Check Answers
			</button>
		</Layout>
	);
}
