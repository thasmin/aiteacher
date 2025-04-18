import {
	useMutation,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { sql } from "bun";
import { Suspense, useState } from "react";
import { z } from "zod";
import Layout from "../components/Layout";
import Paywall from "../components/Paywall";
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
	has_access: boolean;
}
const loadAssessments = createServerFn({ method: "GET" })
	.validator(z.object({ chapterId: z.number() }))
	.handler(async ({ data: { chapterId } }) => {
		const session = await getSession(getCookie("aitSession"));
		if (!session) return { status: "no_session" };
		const assessments: AssessmentData[] = await sql`
		SELECT c.id chapter_id, c.name chapter_name, c.num chapter_num, c.question question,
			ca.id ca_id, ca.answer answer, ca.score score, ha.has_access
		FROM chapters c LEFT JOIN chapter_assessments ca ON ca.chapter_id = c.id
		JOIN has_access ha ON ha.chapter_id = c.id AND ha.user_id = ${session.userId}
		WHERE c.id = ${chapterId} ORDER BY c.num
	`;
		if (!assessments[0]) return { status: "no_chapter" };
		if (!assessments[0].has_access) return { status: "no_access" };
		return {
			status: "success",
			chapterId: assessments[0].chapter_id,
			chapterName: assessments[0].chapter_name,
			chapterNum: assessments[0].chapter_num,
			question: assessments[0].question,
			caId: assessments[0].ca_id,
			score: assessments[0].score,
		};
	});

const assessmentsQueryOptions = (chapterId?: number) => ({
	queryKey: ["chapter", chapterId, "assessments"],
	queryFn: () => loadAssessments({ data: { chapterId: chapterId ?? -1 } }),
	enabled: !!chapterId,
});

const gradeAnswerFn = createServerFn({ method: "POST" })
	.validator(z.object({ chapterId: z.number(), answer: z.string() }))
	.handler(async ({ data: { chapterId, answer } }) => {
		await createChapterAssessment(chapterId, answer);
	});

export const Route = createFileRoute("/assessment/$chapterId")({
	component: RouteComponent,
	params: z.object({ chapterId: z.string().regex(/^\d+$/).transform(Number) }),
	loader: async ({
		context: { queryClient, session },
		params: { chapterId },
	}) => {
		if (!session) throw redirect({ href: "/login" });
		await Promise.all([
			queryClient.ensureQueryData(titleQueryOptions(chapterId)),
			queryClient.ensureQueryData(assessmentsQueryOptions(chapterId)),
		]);
		return { session };
	},
});

function RouteComponent() {
	const { chapterId } = Route.useParams();
	const titleQuery = useSuspenseQuery(titleQueryOptions(chapterId));
	const assessmentsQuery = useSuspenseQuery(assessmentsQueryOptions(chapterId));
	const assessment = assessmentsQuery.data;

	const router = useRouter();
	const queryClient = useQueryClient();
	const gradeAnswer = useMutation({
		mutationFn: useServerFn(gradeAnswerFn),
		onSuccess: () => {
			queryClient.invalidateQueries(assessmentsQueryOptions(chapterId));
			router.navigate({ to: "/chapter/$chapterId", params: { chapterId } });
		},
	});

	const [answer, setAnswer] = useState("");

	return (
		<Layout>
			<div className="max-w-4xl mx-auto">
				{titleQuery.data?.titleName}
				<p>Let's find out what you know and what you need to learn.</p>
				<Suspense fallback={<div>Loading...</div>}>
					<p>
						Providing complete answers will help us understand your knowledge
						and identify areas where you need to focus your study.
					</p>

					{titleQuery.data && assessment?.status === "no_access" && (
						<Paywall titleData={titleQuery.data} />
					)}
					{assessment?.status === "success" && (
						<div>
							<div>
								Chapter {assessment.chapterNum}: {assessment.chapterName}
							</div>
							<div>{assessment.question}</div>
							<textarea
								className="border rounded w-2xl h-20 block"
								value={answer ?? ""}
								onChange={(e) => setAnswer(e.target.value)}
							/>
							{assessment.score && <div>Last score: {assessment.score}</div>}
							<button
								type="button"
								className="border rounded p-1"
								disabled={gradeAnswer.isPending}
								onClick={() =>
									gradeAnswer.mutate({
										data: { chapterId, answer },
									})
								}
							>
								{gradeAnswer.isPending ? "Grading..." : "Grade"}
							</button>
						</div>
					)}
				</Suspense>
			</div>
		</Layout>
	);
}
