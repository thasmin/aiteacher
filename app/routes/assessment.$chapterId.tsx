import {
	useMutation,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { Suspense, useState } from "react";
import { z } from "zod";
import Layout from "../components/Layout";
import Paywall from "../components/Paywall";
import { numericIdSchema } from "../lib/apiHelpers";
import { getSession } from "../lib/auth";
import db from "../lib/db/db";
import createChapterAssessment from "../lib/openai/generateChapterAssessment";
import { chapterQueryOptions } from "../lib/queries";

interface AssessmentData {
	chapterId: number;
	chapterName: string;
	chapterNum: number;
	question: string;
	caId: number;
	answer: string;
	score: number;
	hasAccess: boolean;
}
const loadAssessments = createServerFn({ method: "GET" })
	.validator(z.object({ chapterId: z.number() }))
	.handler(async ({ data: { chapterId } }) => {
		const session = await getSession();
		if (!session) return { status: "no_session" };

		const assessments = await db
			.selectFrom("chapters as c")
			.leftJoin("chapterAssessments as ca", "ca.chapterId", "c.id")
			.innerJoin("hasAccess as ha", (join) =>
				join
					.onRef("ha.chapterId", "=", "c.id")
					.on("ha.userId", "=", session.userId),
			)
			.select([
				"c.id as chapterId",
				"c.name as chapterName",
				"c.num as chapterNum",
				"c.question",
				"ca.id as caId",
				"ca.answer",
				"ca.score",
				"ha.hasAccess",
			])
			.where("c.id", "=", chapterId)
			.orderBy("c.num")
			.execute();
		if (!assessments[0]) return { status: "no_chapter" };
		if (!assessments[0].hasAccess) return { status: "no_access" };
		return {
			status: "success",
			chapterId: assessments[0].chapterId,
			chapterName: assessments[0].chapterName,
			chapterNum: assessments[0].chapterNum,
			question: assessments[0].question,
			caId: assessments[0].caId,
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
	params: z.object({ chapterId: numericIdSchema }),
	loader: async ({
		context: { queryClient, session },
		params: { chapterId },
	}) => {
		if (!session) throw redirect({ href: "/login" });
		await Promise.all([
			queryClient.ensureQueryData(chapterQueryOptions(chapterId)),
			queryClient.ensureQueryData(assessmentsQueryOptions(chapterId)),
		]);
		return { session };
	},
});

function RouteComponent() {
	const { chapterId } = Route.useParams();
	const chapterQuery = useSuspenseQuery(chapterQueryOptions(chapterId));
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
			{chapterQuery.data?.titleName}
			<p>Let's find out what you know and what you need to learn.</p>
			<Suspense fallback={<div>Loading...</div>}>
				<p>
					Providing complete answers will help us understand your knowledge and
					identify areas where you need to focus your study.
				</p>

				<Paywall
					show={!!chapterQuery.data && assessment?.status === "no_access"}
					titleName={chapterQuery.data?.titleName}
				/>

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
		</Layout>
	);
}
