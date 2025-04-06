import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { sql } from "bun";
import dayjs from "dayjs";
import { marked } from "marked";
import { getCookie } from "vinxi/http";
import { z } from "zod";
import Layout from "../../components/Layout";
import { createEvaluation } from "../../lib/openai/createEvaluation";
import recreateQuestions from "../../lib/openai/recreateQuestions";
import { getUser } from "../../lib/utils";

interface EvalData {
	id: number;
	score: number;
	graded_at: Date | null;
	lesson: string | null;
	lo_id: number;
	lo_name: string;
	chapter_id: number;
	chapter_name: string;
	chapter_num: number;
}

interface QuestionData {
	eval_id: number;
	question_id: number;
	text: string;
	type: "multiple_choice" | "short_answer";
	answer_id: number;
	answer_text: string;
	score: number;
	feedback: string;
	options: string[];
	correct_option: number;
}

const loadUserProgress = createServerFn({ method: "GET" })
	.validator(z.object({ userId: z.number() }))
	.handler(async ({ data: { userId } }) => {
		const userSql = getUser(getCookie("aitSession"));
		const evaluationsSql: Promise<EvalData[]> = sql`
			SELECT e.id, e.score, e.graded_at, e.lesson,
				lo.id lo_id, lo.name lo_name,
				c.id chapter_id, c.name chapter_name, c.num chapter_num
			FROM evaluations e
			JOIN learning_objectives lo ON e.lo_id = lo.id
			JOIN chapters c ON lo.chapter_id = c.id
			WHERE e.user_id = ${userId}`;
		const questionsSql: Promise<QuestionData[]> = sql`
			SELECT q.eval_id, q.id question_id, q.text, q.type, q.options, q.correct_option,
			a.id answer_id, a.answer_text, a.score, a.feedback
			FROM evaluations e
			JOIN questions q ON q.eval_id = e.id
			LEFT JOIN answers a ON a.question_id = q.id
			WHERE e.user_id = ${userId}
			ORDER BY q.id
		`;
		const [user, evaluations, questions] = await Promise.all([
			userSql,
			evaluationsSql,
			questionsSql,
		]);
		console.log(await questionsSql);
		return {
			user,
			evaluations: evaluations.map((e) => ({
				id: e.id,
				score: e.score,
				gradedAt: e.graded_at,
				lesson: e.lesson,
				loId: e.lo_id,
				loName: e.lo_name,
				chapterId: e.chapter_id,
				chapterName: e.chapter_name,
				chapterNum: e.chapter_num,
			})),
			questions: questions.map((q) => ({
				evalId: q.eval_id,
				questionId: q.question_id,
				text: q.text,
				type: q.type,
				answerId: q.answer_id,
				answerText: q.answer_text,
				score: q.score,
				feedback: q.feedback,
				options: q.options,
				correctOption: q.correct_option,
			})),
		};
	});

const recalcQs = createServerFn({ method: "POST" })
	.validator(z.object({ evalId: z.number() }))
	.handler(async ({ data: { evalId } }) => recreateQuestions(evalId));

const recalcEvaluation = createServerFn({ method: "POST" })
	.validator(z.object({ userId: z.number(), evalId: z.number() }))
	.handler(async ({ data: { userId, evalId } }) => {
		await createEvaluation({ userId }, evalId);
	});

export const Route = createFileRoute("/admin/users_/$userId/progress")({
	params: z.object({ userId: z.string().regex(/^\d+$/).transform(Number) }),
	beforeLoad: async ({ params, context: { user } }) => {
		if (user?.role !== "admin") throw redirect({ to: "/" });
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
			<div className="max-w-4xl mx-auto">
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
									Recreate Questions{" "}
									{recalcQuestions.isPending && <div>...</div>}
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
												{q.options.map((o, i) => (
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
			</div>
		</Layout>
	);
}
