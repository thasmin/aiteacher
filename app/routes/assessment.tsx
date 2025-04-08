import {
	useMutation,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { sql } from "bun";
import { Suspense, useState } from "react";
import { z } from "zod";
import Layout from "../components/Layout";
import createChapterAssessment from "../lib/openai/generateChapterAssessment";
import { titleQueryOptions } from "../lib/queries";
import { getSession } from "../lib/utils";

interface AssessmentData {
	chapter_id: number;
	chapter_name: string;
	chapter_num: number;
	question: string;
	ca_id: number;
	answer: string;
	score: number;
}
const loadAssessments = createServerFn({ method: "GET" }).handler(async () => {
	const session = await getSession(getCookie("aitSession"));
	if (!session) return [];
	const assessments: AssessmentData[] = await sql`
		SELECT c.id chapter_id, c.name chapter_name, c.num chapter_num, c.question question,
			ca.id ca_id, ca.answer answer, ca.score score
		FROM chapters c LEFT JOIN chapter_assessments ca ON ca.chapter_id = c.id
		WHERE c.title_id = ${session.titleId} ORDER BY c.num
	`;
	return assessments.map((a) => ({
		chapterId: a.chapter_id,
		chapterName: a.chapter_name,
		chapterNum: a.chapter_num,
		question: a.question,
		caId: a.ca_id,
		score: a.score,
	}));
});

const assessmentsQueryOptions = (titleId?: number) => ({
	queryKey: ["title", titleId, "assessments"],
	queryFn: () => loadAssessments(),
	enabled: !!titleId,
});

const gradeAnswerFn = createServerFn({ method: "POST" })
	.validator(z.object({ chapterId: z.number(), answer: z.string() }))
	.handler(async ({ data: { chapterId, answer } }) => {
		await createChapterAssessment(chapterId, answer);
	});

export const Route = createFileRoute("/assessment")({
	component: RouteComponent,
	loader: async ({ context: { queryClient, session } }) => {
		if (!session) throw redirect({ href: "/login" });
		await Promise.all([
			queryClient.ensureQueryData(titleQueryOptions(session.chapterId)),
			queryClient.ensureQueryData(assessmentsQueryOptions(session.chapterId)),
		]);
		return { session };
	},
});

function RouteComponent() {
	const { session } = Route.parentRoute.useLoaderData();
	const titleQuery = useSuspenseQuery(titleQueryOptions(session?.chapterId));
	const assessmentsQuery = useSuspenseQuery(
		assessmentsQueryOptions(session?.titleId),
	);

	const queryClient = useQueryClient();
	const gradeAnswer = useMutation({
		mutationFn: useServerFn(gradeAnswerFn),
		onSuccess: () =>
			queryClient.invalidateQueries(assessmentsQueryOptions(session?.titleId)),
	});

	const [answers, setAnswers] = useState<string[]>([]);

	return (
		<Layout>
			<div className="max-w-4xl mx-auto">
				<p>Let's find out what you know and what you need to learn.</p>
				<Suspense fallback={<div>Loading...</div>}>
					<p>
						We've divided {titleQuery.data?.titleName} into chapters. We're
						going to ask you one question about each chapter.
					</p>
					<p>
						Providing complete answers will help us understand your knowledge
						and identify areas where you need to focus your study.
					</p>

					<ol className="flex flex-col gap-4">
						{assessmentsQuery.data.map((a, ndx) => (
							<li key={a.chapterId}>
								<div>
									Chapter {a.chapterNum}: {a.chapterName}
								</div>
								<div>{a.question}</div>
								<textarea
									className="border rounded w-2xl h-20 block"
									value={answers[ndx] ?? ""}
									onChange={(e) => {
										setAnswers((as) => {
											const answers = [...as];
											answers[ndx] = e.target.value;
											return answers;
										});
									}}
								/>
								{a.score && <div>Last score: {a.score}</div>}
								<button
									type="button"
									className="border rounded p-1"
									onClick={() =>
										gradeAnswer.mutate({
											data: { chapterId: a.chapterId, answer: answers[ndx] },
										})
									}
								>
									Grade
								</button>
							</li>
						))}
					</ol>
				</Suspense>
			</div>
		</Layout>
	);
}
