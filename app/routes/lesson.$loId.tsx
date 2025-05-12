import { useMutation, useQuery } from "@tanstack/react-query";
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
import { ArrowIcon } from "../lib/icons";
import getQuestions from "../lib/openai/getQuestion";
import { loQueryOptions } from "../lib/queries";
import answerQuestions from "../lib/serverFns/answerQuestions";

const getLO = async (loId: number) => {
	return db
		.selectFrom("learningObjectives as lo")
		.leftJoin("latestEvaluations as l", "lo.id", "l.loId")
		.innerJoin("chapters as c", "lo.chapterId", "c.id")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.select([
			"lo.id",
			"lo.name",
			"lo.description",
			"l.lesson",
			"c.name as chapterName",
			"c.num as chapterNum",
			"t.name as titleName",
		])
		.where("lo.id", "=", loId)
		.executeTakeFirstOrThrow();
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
			.orderBy("q.type", "asc")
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
	const loQuery = useQuery(loQuestionsQueryOptions(loId));
	const lo = loQuery.data?.lo;
	const questions = loQuery.data?.questions;

	const [answers, setAnswers] = useState<string[]>([]);

	const router = useRouter();
	const answerMutation = useMutation({
		mutationFn: useServerFn(answerQuestions),
		onSuccess: () =>
			router.navigate({ to: "/feedback/$loId", params: { loId } }),
	});
	const handleCheckAnswers = async () => {
		if (!questions) return;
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

	if (!lo || !questions)
		return (
			<Layout>
				<div className="animate-spin">loading...</div>
			</Layout>
		);

	return (
		<Layout title={lo.name}>
			<div className="h-full flex flex-col gap-4">
				<div className="rounded-4xl overflow-hidden flex-1 bg-white">
					<div
						className="flex transition-transform duration-300 ease-in-out h-full"
						style={{ transform: `translateX(-${currentCardIndex * 100}%)` }}
					>
						<div className="min-w-full h-full overflow-scroll">
							<h3 className="text-xl font-bold px-20 py-4 border-b border-[#F1F0EC]">
								Assess your knowledge
							</h3>
							<div
								className="prose max-w-full px-20 py-4 prose-hr:my-8"
								dangerouslySetInnerHTML={{
									__html: marked(lo.lesson ?? "") as string,
								}}
							/>
						</div>

						{questions.map((q, index) => (
							<AskQuestion
								key={q.id}
								index={index}
								question={q}
								answer={answers[index]}
								onAnswer={(a) => {
									const update = [...answers];
									update[index] = a;
									setAnswers(update);
								}}
							/>
						))}
					</div>
				</div>
				<div className="flex justify-center">
					<div className="flex items-center gap-1 px-2 py-1 bg-black rounded-full text-white tracking-tighter">
						<button
							type="button"
							onClick={handlePrevCard}
							className="rotate-180"
						>
							<ArrowIcon />
						</button>
						<button
							type="button"
							onClick={handleCheckAnswers}
							disabled={
								answers.filter((a) => a !== "").length !== questions.length
							}
							className={
								currentCardIndex >= totalCards - 1 ? "disabled:opacity-50" : ""
							}
						>
							{currentCardIndex < totalCards - 1
								? `${currentCardIndex + 1} of ${totalCards}`
								: "Check answers"}
						</button>
						{currentCardIndex < totalCards - 1 && (
							<button type="button" onClick={handleNextCard}>
								<ArrowIcon />
							</button>
						)}
					</div>
				</div>
			</div>
		</Layout>
	);
}
