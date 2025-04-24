import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { marked } from "marked";
import { useState } from "react";
import { z } from "zod";
import AskQuestion from "../components/AskQuestion";
import Layout from "../components/Layout";
import { numericIdSchema } from "../lib/apiHelpers";
import { getSession } from "../lib/auth";
import { loadSession } from "../lib/authClient";
import db from "../lib/db/db";
import getQuestions from "../lib/openai/getQuestion";
import { loQueryOptions } from "../lib/queries";
import answerQuestions from "../lib/serverFns/answerQuestions";

interface LOData {
	id: number;
	name: string;
	description: string;
	lesson: string;
	chapterName: string;
	chapterNum: number;
	titleName: string;
	hasGradedEvaluation?: boolean;
}

interface LOQuestion {
	questionId: number | null;
	questionText: string;
	type: "short_answer" | "multiple_choice";
	options: string[] | null;
	correctOption: number | null;
	answerId: number | null;
	answerText: string | null;
	selectedOption: number | null;
	isCorrect: boolean | null;
	score: number | null;
	feedback: string | null;
}

const getLO = async (loId: number) => {
	const evalLessonSubquery = db
		.selectFrom("evaluations")
		.select(["id", "loId", "lesson"])
		.where("loId", "=", loId)
		.where("gradedAt", "is not", null)
		.orderBy("gradedAt", "desc")
		.limit(1);

	const loRows = await db
		.selectFrom("learningObjectives as lo")
		.leftJoin(evalLessonSubquery.as("l"), "lo.id", "l.loId")
		.innerJoin("chapters as c", "lo.chapterId", "c.id")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.select((eb) => [
			"lo.id",
			"lo.name",
			"lo.description",
			eb.fn.coalesce("l.lesson", "lo.initialLesson").as("lesson"),
			"c.name as chapterName",
			"c.num as chapterNum",
			"t.name as titleName",
			eb("l.id", "is not", null).as("hasGradedEvaluation"),
		])
		.where("lo.id", "=", loId)
		.executeTakeFirst();

	if (!loRows) throw new Error("loadLOQuestions: Learning objective not found");

	return {
		id: loRows.id,
		chapterName: loRows.chapterName,
		chapterNum: loRows.chapterNum,
		titleName: loRows.titleName,
		name: loRows.name,
		description: loRows.description,
		lesson: loRows.lesson,
		hasGradedEvaluation: loRows.hasGradedEvaluation,
	};
};

export const loadLOQuestions = createServerFn({ method: "GET" })
	.validator((data: { loId: number }) => data.loId)
	.handler(async ({ data: loId }) => {
		const session = await getSession();
		if (!session) throw new Error("No session found");

		const lo = await getLO(loId);

		const evalSubquery = db
			.selectFrom("evaluations")
			.select(db.fn.max<number>("id").as("id"))
			.where("loId", "=", loId)
			.where("userId", "=", session.userId);

		const data = await db
			.selectFrom("questions as q")
			.innerJoin("evaluations as e", (join) =>
				join.onRef("q.evalId", "=", "e.id").on("e.id", "in", evalSubquery),
			)
			.select([
				"q.id as questionId",
				"q.text as questionText",
				"q.type",
				"q.options",
				"q.correctOption",
			])
			.orderBy("q.id")
			.execute();

		if (data.length > 0 && data[0].questionId) {
			return {
				lo,
				questions: data.map((d) => ({
					id: d.questionId ?? -1,
					text: d.questionText,
					type: d.type,
					options: d.options,
					correctOption: d.correctOption,
				})),
			};
		}

		return { lo, questions: await getQuestions(loId) };
	});

const loQuestionsQueryOptions = (loId: number) => ({
	queryKey: ["lo", loId, "questions"],
	queryFn: () => loadLOQuestions({ data: { loId } }),
});

export const Route = createFileRoute("/lesson/$loId")({
	component: RouteComponent,
	params: z.object({ loId: numericIdSchema }),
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
