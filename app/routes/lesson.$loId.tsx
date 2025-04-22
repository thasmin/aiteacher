import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { sql } from "bun";
import { marked } from "marked";
import { useState } from "react";
import { z } from "zod";
import AskQuestion from "../components/AskQuestion";
import Layout from "../components/Layout";
import { getSession } from "../lib/auth";
import { loadSession } from "../lib/authClient";
import getQuestions from "../lib/openai/getQuestion";
import { loQueryOptions } from "../lib/queries";
import answerQuestions from "../lib/serverFns/answerQuestions";

interface LOData {
	id: number;
	name: string;
	description: string;
	lesson: string;
	chapter_name: string;
	chapter_num: number;
	title_name: string;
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
		const session = await getSession();
		if (!session) throw new Error("No session found");

		const loRows: LOData = await sql`
		WITH eval_lesson AS (
			SELECT id, lo_id, lesson FROM evaluations
			WHERE lo_id = ${loId} AND lesson IS NOT NULL ORDER BY graded_at desc LIMIT 1
		)
		SELECT 
			lo.id, name, description, COALESCE(l.lesson, initial_lesson) lesson,
			c.name chapter_name, c.num chapter_num, t.name title_name	
		FROM learning_objectives lo LEFT JOIN eval_lesson l ON lo.id = l.lo_id
		JOIN chapters c ON lo.chapter_id = c.id
		JOIN titles t ON c.title_id = t.id
		WHERE lo.id = ${loId}`;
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
			chapterName: loRows[0].chapter_name,
			chapterNum: loRows[0].chapter_num,
			titleName: loRows[0].title_name,
			name: loRows[0].name,
			description: loRows[0].description,
			lesson: loRows[0].lesson,
			hasGradedEvaluation: loRows[0].has_graded_evaluation,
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

export const Route = createFileRoute("/lesson/$loId")({
	component: RouteComponent,
	params: z.object({ loId: z.string().regex(/^\d+$/).transform(Number) }),
	loader: async ({ context: { queryClient }, params: { loId } }) => {
		if (!loadSession()) throw redirect({ href: "/login" });
		await queryClient.ensureQueryData(loQueryOptions(loId));
	},
});

function RouteComponent() {
	const { loId } = Route.useParams();
	const loQuery = useSuspenseQuery(loQuestionsQueryOptions(loId));
	const lo = loQuery.data.lo;
	const questions = loQuery.data.questions;

	const [answers, setAnswers] = useState<string[]>([]);

	const router = useRouter();
	const answerMutation = useMutation({
		mutationFn: useServerFn(answerQuestions),
		onSuccess: () =>
			router.navigate({ to: "/feedback/$loId", params: { loId } }),
	});
	const handleCheckAnswers = async () => {
		answerMutation.mutate({
			data: answers.map((answer, index) => ({
				questionId: questions[index].id,
				answer,
			})),
		});
	};

	const [currentCardIndex, setCurrentCardIndex] = useState(0);
	const totalCards = questions ? questions.length + 1 : 1; // +1 for the lesson card

	const handlePrevCard = () => {
		setCurrentCardIndex((prev) => Math.max(0, prev - 1));
	};

	const handleNextCard = () => {
		setCurrentCardIndex((prev) => Math.min(totalCards - 1, prev + 1));
	};

	return (
		<Layout>
			<h1>{loQuery.data?.lo.titleName}</h1>
			<h2>
				Chapter {loQuery.data?.lo.chapterNum}: {loQuery.data?.lo.chapterName}
			</h2>
			<div>Learning Objective: {lo.name}</div>
			<div className="text-sm text-gray-600">{lo.description}</div>

			<div className="mt-6 text-center flex gap-4 items-center justify-center">
				<div>
					Answered {answers.filter((a) => a !== "").length} of{" "}
					{questions.length} questions
				</div>
				<button
					type="button"
					className="rounded border bg-blue-500 text-white py-2 px-6 disabled:opacity-50"
					disabled={answers.filter((a) => a !== "").length !== questions.length}
					onClick={handleCheckAnswers}
				>
					Check Answers
				</button>
			</div>

			<div className="relative mt-6">
				<div className="flex justify-between items-center mb-4">
					<button
						type="button"
						className="rounded border bg-gray-200 py-1 px-3 hover:bg-gray-300 disabled:opacity-50"
						onClick={handlePrevCard}
						disabled={currentCardIndex === 0}
					>
						Previous
					</button>
					<div className="text-sm text-gray-500">
						{currentCardIndex + 1} of {totalCards}
					</div>
					<button
						type="button"
						className="rounded border bg-gray-200 py-1 px-3 hover:bg-gray-300 disabled:opacity-50"
						onClick={handleNextCard}
						disabled={currentCardIndex === totalCards - 1}
					>
						Next
					</button>
				</div>

				<div className="overflow-hidden">
					<div
						className="flex transition-transform duration-300 ease-in-out"
						style={{ transform: `translateX(-${currentCardIndex * 100}%)` }}
					>
						{lo && !lo.hasGradedEvaluation && (
							<div className="min-w-full px-2">
								<div className="bg-white rounded-lg shadow-md p-6 mb-1">
									<h3 className="text-xl font-semibold mb-4">
										Feedback from your assessment
									</h3>
									<div
										className="prose"
										dangerouslySetInnerHTML={{
											__html: marked(lo.lesson) as string,
										}}
									/>
								</div>
							</div>
						)}

						{questions.map((q, index) => (
							<div key={q.id} className="min-w-full px-2">
								<div className="bg-white rounded-lg shadow-md p-6 mb-1">
									<h3 className="text-xl font-semibold mb-4">
										Question {index + 1}
									</h3>
									<AskQuestion
										question={q}
										answer={answers[index]}
										onAnswer={(a) => {
											const update = [...answers];
											update[index] = a;
											setAnswers(update);
										}}
									/>
								</div>
							</div>
						))}
					</div>
				</div>
			</div>
		</Layout>
	);
}
