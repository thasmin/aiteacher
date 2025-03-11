import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { sql } from "bun";
import { Suspense } from "react";
import { z } from "zod";
import AskQuestion from "../components/AskQuestion";
import Layout from "../components/Layout";
import getQuestions, { type Question } from "../lib/openai/getQuestion";
import { loQueryOptions, titleQueryOptions } from "../lib/queries";

const qsSchema = z.object({ loId: z.number() });
export const Route = createFileRoute("/ask-question")({
	component: RouteComponent,
	validateSearch: (qs) => qsSchema.parse(qs),
	loaderDeps: (opts) => opts.search,
	loader: async ({ context: { queryClient, session }, deps: { loId } }) => {
		if (!session) throw redirect({ href: "/login" });
		queryClient.ensureQueryData(titleQueryOptions(session.chapterId));
		queryClient.ensureQueryData(loQueryOptions(loId));
	},
});

interface GetLO {
	lo_id: number;
	lo_name: string;
	lo_description: string;
	question_id: number | null;
	question_text: string;
	type: "short_answer" | "multiple_choice";
	options: string[] | null;
	correct_option: number | null;
}

interface LO {
	id: number;
	name: string;
}
export const loadAskQuestion = createServerFn({ method: "GET" })
	.validator((data: { loId: number }) => data.loId)
	.handler(
		async ({
			data: loId,
		}): Promise<{ question: Question | null; lo: LO | null }> => {
			const data: GetLO[] = await sql`
			SELECT 
				lo.id lo_id, lo.name lo_name,
				q.id question_id, q.text question_text, q.type, q.options, q.correct_option
			FROM learning_objectives lo
			LEFT JOIN questions q ON lo.id = q.lo_id
			WHERE lo.id = ${loId} AND q.id NOT IN (SELECT question_id FROM answers)
			ORDER BY q.id ASC
			LIMIT 1
		`;

			const loData = data[0];
			if (!loData) {
				console.error("Learning objective not found");
				return { question: null, lo: null };
			}
			const lo = { id: loData.lo_id, name: loData.lo_name };

			let question: Question | null = null;
			if (loData.question_id) {
				if (loData.type === "multiple_choice") {
					return {
						lo,
						question: {
							id: loData.question_id,
							text: loData.question_text,
							type: "multiple_choice",
							options: loData.options ?? [],
							correctOption: loData.correct_option ?? -1,
						},
					};
				}
				if (loData.type === "short_answer") {
					return {
						lo,
						question: {
							id: loData.question_id,
							text: loData.question_text,
							type: "short_answer",
							options: null,
							correctOption: null,
						},
					};
				}
			} else {
				const newQuestions = await getQuestions(loId);
				if (newQuestions.length === 0) return { question: null, lo: null };

				const newQuestion = newQuestions[0];
				if (newQuestion.type === "multiple_choice") {
					if (!newQuestion.options || newQuestion.correctOption === undefined) {
						console.error("Invalid multiple choice question");
						return { question: null, lo: null };
					}
					question = {
						id: newQuestion.id,
						text: newQuestion.text,
						type: "multiple_choice",
						options: newQuestion.options,
						correctOption: newQuestion.correctOption,
					};
				} else {
					question = {
						id: newQuestion.id,
						text: newQuestion.text,
						type: "short_answer",
						options: null,
						correctOption: null,
					};
				}
			}
			return { question, lo };
		},
	);

export const askQuestionQueryOptions = (loId: number) => ({
	queryKey: ["lo", loId],
	queryFn: () => loadAskQuestion({ data: { loId } }),
});

function RouteComponent() {
	const { session } = Route.parentRoute.useLoaderData();
	const titleQuery = useSuspenseQuery(titleQueryOptions(session?.chapterId));
	const { loId } = Route.useSearch();
	const loQuery = useSuspenseQuery(askQuestionQueryOptions(loId));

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
