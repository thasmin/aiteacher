import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { useState } from "react";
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
	const chapterQuery = useQuery(chapterQueryOptions(chapterId));
	const assessmentsQuery = useQuery(assessmentsQueryOptions(chapterId));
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
		<Layout
			title={
				assessment ? (
					<div className="flex gap-5 text-2xl tracking-tight">
						<div>Chapter {assessment.chapterNum}</div>
						<strong>{assessment.chapterName}</strong>
					</div>
				) : null
			}
		>
			<Paywall
				show={!!chapterQuery.data && assessment?.status === "no_access"}
				titleName={chapterQuery.data?.titleName}
			/>

			{assessment?.status === "success" && (
				<div className="relative bg-white px-20 pt-5 pb-20 flex flex-col gap-8 rounded-4xl w-[1100px] max-w-[90vw]">
					<div className="text-2xl font-semibold">Assess your knowledge</div>
					<div className="prose">{assessment.question}</div>
					<textarea
						className="grow p-6 rounded-2xl bg-[#F9F9F9] h-20 block min-h-[300px]"
						value={answer ?? ""}
						onChange={(e) => setAnswer(e.target.value)}
					/>
					<button
						type="button"
						className="border px-3 py-1 absolute bottom-0 translate-y-1/2 right-20 bg-black text-white rounded-full flex gap-1"
						disabled={gradeAnswer.isPending}
						onClick={() => gradeAnswer.mutate({ data: { chapterId, answer } })}
					>
						{gradeAnswer.isPending ? (
							"Grading..."
						) : (
							<>
								<span>Check answer</span>
								<svg className="w-6 h-6 fill-none" viewBox="0 0 25 26">
									<title>arrow</title>
									<path
										d="M14.1128 6.30966L20.5311 13.5381M20.5311 13.5381L13.6242 20.3011M20.5311 13.5381L4.54086 12.9797"
										stroke="white"
										strokeWidth="2"
										strokeLinecap="round"
										strokeLinejoin="round"
									/>
								</svg>
							</>
						)}
					</button>
				</div>
			)}
		</Layout>
	);
}
