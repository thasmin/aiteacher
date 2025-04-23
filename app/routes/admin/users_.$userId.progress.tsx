import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import dayjs from "dayjs";
import { marked } from "marked";
import { z } from "zod";
import Layout from "../../components/Layout";
import { loadSession } from "../../lib/authClient";
import db from "../../lib/db/db";
import { createEvaluation } from "../../lib/openai/createEvaluation";
import recreateQuestions from "../../lib/openai/recreateQuestions";

interface EvalData {
	id: number;
	score: number;
	gradedAt: Date | null;
	lesson: string | null;
	loId: number;
	loName: string;
	chapterId: number;
	chapterName: string;
	chapterNum: number;
}

interface QuestionData {
	evalId: number;
	questionId: number;
	text: string;
	type: "multiple_choice" | "short_answer";
	answerId: number;
	answerText: string;
	score: number;
	feedback: string;
	options: string[];
	correctOption: number;
}

const loadUserProgress = createServerFn({ method: "GET" })
	.validator(z.object({ userId: z.string() }))
	.handler(async ({ data: { userId } }) => {
		const userSql = loadSession();
		const evaluationsSql = db
			.selectFrom("evaluations as e")
			.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
			.innerJoin("chapters as c", "lo.chapterId", "c.id")
			.select([
				"e.id",
				"e.score",
				"e.gradedAt",
				"e.lesson",
				"lo.id as loId",
				"lo.name as loName",
				"c.id as chapterId",
				"c.name as chapterName",
				"c.num as chapterNum",
			])
			.where("e.userId", "=", userId)
			.execute();
		const questionsSql = db
			.selectFrom("evaluations as e")
			.innerJoin("questions as q", "q.evalId", "e.id")
			.leftJoin("answers as a", "a.questionId", "q.id")
			.select([
				"q.evalId",
				"q.id as questionId",
				"q.text",
				"q.type",
				"q.options",
				"q.correctOption",
				"a.id as answerId",
				"a.answerText",
				"a.score",
				"a.feedback",
			])
			.where("e.userId", "=", userId)
			.orderBy("q.id")
			.execute();
		const [user, evaluations, questions] = await Promise.all([
			userSql,
			evaluationsSql,
			questionsSql,
		]);
		return {
			user,
			evaluations,
			questions,
		};
	});

const recalcQs = createServerFn({ method: "POST" })
	.validator(z.object({ evalId: z.number() }))
	.handler(async ({ data: { evalId } }) => recreateQuestions(evalId));

const recalcEvaluation = createServerFn({ method: "POST" })
	.validator(z.object({ userId: z.string(), evalId: z.number() }))
	.handler(async ({ data: { userId, evalId } }) => {
		await createEvaluation({ userId }, evalId);
	});

export const Route = createFileRoute("/admin/users_/$userId/progress")({
	params: z.object({ userId: z.string() }),
	beforeLoad: async () => {
		const session = await loadSession();
		if (session?.role !== "admin") throw redirect({ to: "/" });
	},
	loader: async ({ params, context: { queryClient } }) => {
		await queryClient.ensureQueryData({
			queryKey: ["user", params.userId, "progress"],
			queryFn: () => loadUserProgress({ data: params }),
		});
	},
	component: RouteComponent,
});

function RouteComponent() {
	const params = Route.useParams();
	const loadUserProgressFn = useServerFn(loadUserProgress);
	const queryKey = ["user", params.userId, "progress"];
	const progress = useQuery({
		queryKey,
		queryFn: () => loadUserProgressFn({ data: params }),
	});
	const { user, evaluations, questions } = progress.data ?? {
		user: null,
		evaluations: [],
		questions: [],
	};

	const queryClient = useQueryClient();
	const recalcQuestions = useMutation({
		mutationFn: useServerFn(recalcQs),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey });
		},
	});
	const recalcEval = useMutation({
		mutationFn: useServerFn(recalcEvaluation),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey });
		},
	});

	if (!user) return <Layout>Loading...</Layout>;

	return (
		<Layout>
			<h1 className="text-2xl font-bold mb-6">User Progress</h1>
			<div>{user?.name}</div>

			<h2 className="mt-4 text-xl">Evaluations</h2>
			{evaluations.map((e) => (
				<div key={e.id} className="mb-5">
					<div className="border rounded p-2 text-center">
						<div>
							{e.loName} for {e.chapterName}
						</div>
						<div>
							Score: {e.score}{" "}
							{e.gradedAt ? `on ${dayjs(e.gradedAt).format("MMMM d")}` : ""}
						</div>
						<div className="flex gap-2 justify-center">
							<button
								type="button"
								className="p-1 rounded border"
								onClick={() =>
									recalcQuestions.mutate({ data: { evalId: e.id } })
								}
							>
								Recreate Questions {recalcQuestions.isPending && <div>...</div>}
							</button>
							<button
								type="button"
								className="p-1 rounded border"
								onClick={() =>
									recalcEval.mutate({
										data: { userId: user.id, evalId: e.id },
									})
								}
							>
								Recalculate Evaluation and Lesson{" "}
								{recalcEval.isPending && <div>...</div>}
							</button>
						</div>
					</div>
					{questions
						.filter((q) => q.evalId === e.id)
						.map((q) => (
							<div key={q.questionId} className="flex border rounded">
								<div className="p-1 border-r w-20 shrink-0">
									{q.score && q.type === "multiple_choice" && (
										<div>{q.score === 100 ? "Correct" : "Incorrect"}</div>
									)}
									{q.score && q.type === "short_answer" && (
										<div>Score: {q.score}</div>
									)}
								</div>
								<div className="p-1 grow">
									{q.text}
									{!q.score && q.type === "multiple_choice" && (
										<ol className="list-decimal ml-5">
											{q.options?.map((o, i) => (
												<li key={i}>
													{q.correctOption === i && "* "}
													{o}
												</li>
											))}
										</ol>
									)}
								</div>
							</div>
						))}
					{e.lesson && (
						<div
							className="prose border rounded p-1 text-sm"
							dangerouslySetInnerHTML={{
								__html: marked(e.lesson) as string,
							}}
						/>
					)}
				</div>
			))}
		</Layout>
	);
}
