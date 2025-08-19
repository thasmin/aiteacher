import { TRPCError } from "@trpc/server";
import z from "zod";
import { notifyBugsnag } from "../../postgres/utils";
import db from "../lib/db/db";
import createEvaluation from "../lib/openai/createEvaluation";
import getAnswerFeedback from "../lib/openai/getAnswerFeedback";
import generateQuestions from "../lib/openai/getQuestion";
import { type FeedbackUpdate, subscribeFeedbackUpdates } from "../lib/redis";
import { getBoss } from "../workers/pgBoss";
import { checkAllLearningObjectivesCompleted } from "./chapters";
import { authedProcedure } from "./common";
import { createTRPCRouter } from "./init";

export const losRouter = createTRPCRouter({
	questions: authedProcedure
		.input(
			z.object({
				titleSlug: z.string(),
				chapterSlug: z.string(),
				loSlug: z.string(),
			}),
		)
		.query(
			async ({
				ctx: { session },
				input: { titleSlug, chapterSlug, loSlug },
			}) => {
				const lo = await db
					.selectFrom("learningObjectives as lo")
					.innerJoin("chapters as c", "lo.chapterId", "c.id")
					.innerJoin("titles as t", "c.titleId", "t.id")
					.select([
						"lo.id",
						"lo.name",
						"lo.description",
						"c.name as chapterName",
						"c.num as chapterNum",
						"t.name as titleName",
					])
					.where("lo.slug", "=", loSlug)
					.where("c.slug", "=", chapterSlug)
					.where("t.slug", "=", titleSlug)
					.executeTakeFirst();
				if (!lo)
					throw new TRPCError({
						code: "NOT_FOUND",
						message: "Learning Objective not found",
					});

				const jobs = await db
					.selectFrom("pgboss.job as j")
					.select(["id", "data", "state"])
					.where("j.name", "=", "llm-queue")
					.where("j.state", "in", ["active", "created", "retry"])
					.execute();
				const existingJob = jobs.find(
					(j) =>
						j.data && j.data.loId === lo.id && j.data.userId === session.userId,
				);

				if (existingJob?.state === "active") {
					let attempts = 0;
					const maxAttempts = 60;
					while (attempts < maxAttempts) {
						const jobStatus = await db
							.selectFrom("pgboss.job as j")
							.select(["state"])
							.where("j.id", "=", existingJob.id)
							.executeTakeFirst();
						if (
							!jobStatus ||
							jobStatus.state === "completed" ||
							jobStatus.state === "failed"
						) {
							break;
						}
						await new Promise((resolve) => setTimeout(resolve, 500));
						attempts++;
					}

					if (attempts >= maxAttempts) {
						const boss = await getBoss();
						await boss.cancel("llm-queue", existingJob.id);
					}
				} else if (existingJob) {
					const boss = await getBoss();
					await boss.cancel("llm-queue", existingJob.id);
				}

				let evaluation = await db
					.selectFrom("evaluations as e")
					.select(["e.id", "e.lesson"])
					.where("e.userId", "=", session.userId)
					.where("e.loId", "=", lo.id)
					.orderBy("e.createdAt", "desc")
					.limit(1)
					.executeTakeFirst();
				if (!evaluation) {
					await generateQuestions(lo.id, session.userId);
					evaluation = await db
						.selectFrom("evaluations as e")
						.select(["e.id", "e.lesson"])
						.where("e.userId", "=", session.userId)
						.where("e.loId", "=", lo.id)
						.orderBy("e.createdAt", "desc")
						.limit(1)
						.executeTakeFirst();
				}
				if (!evaluation)
					throw new TRPCError({
						code: "NOT_FOUND",
						message: "Evaluation not found",
					});

				// if the latest evaluation has unanswered questions, return them
				const data = await db
					.selectFrom("questions as q")
					.leftJoin("answers as a", "q.id", "a.questionId")
					.select([
						"q.id as questionId",
						"q.text as questionText",
						"q.type",
						"q.options",
						"q.correctOption",
						"a.id as answerId",
					])
					.where("a.id", "is", null)
					.orderBy("q.type", "asc")
					.orderBy("q.id")
					.where("q.evalId", "=", evaluation.id)
					.execute();
				if (evaluation.lesson !== null && data.length > 0)
					return {
						lo: { ...lo, lesson: evaluation.lesson },
						questions: data.map((d) => ({
							id: d.questionId,
							text: d.questionText,
							type: d.type,
							options: d.options,
							correctOption: d.correctOption,
						})),
					};

				const questions = await generateQuestions(lo.id, session.userId);
				const lesson = await db
					.selectFrom("evaluations as e")
					.select(["lesson"])
					.where("loId", "=", lo.id)
					.where("userId", "=", session.userId)
					.orderBy("createdAt", "desc")
					.limit(1)
					.executeTakeFirstOrThrow()
					.then((r) => r.lesson);
				return { lo: { ...lo, lesson }, questions };
			},
		),

	answers: authedProcedure
		.input(
			z.object({
				titleSlug: z.string(),
				chapterSlug: z.string(),
				loSlug: z.string(),
			}),
		)
		.query(
			async ({
				ctx: { session },
				input: { titleSlug, chapterSlug, loSlug },
			}) => {
				const evl = await db
					.selectFrom("learningObjectives as lo")
					.innerJoin("chapters as c", "lo.chapterId", "c.id")
					.innerJoin("titles as t", "c.titleId", "t.id")
					.innerJoin("latestEvaluations as e", "lo.id", "e.loId")
					.select([
						"lo.id as loId",
						"lo.name",
						"lo.description",
						"e.id as evalId",
						"e.lesson",
					])
					.where("lo.slug", "=", loSlug)
					.where("c.slug", "=", chapterSlug)
					.where("t.slug", "=", titleSlug)
					.where("e.userId", "=", session.userId)
					.orderBy("e.id", "desc")
					.limit(1)
					.executeTakeFirst();
				if (!evl)
					throw new TRPCError({
						code: "NOT_FOUND",
						message: "Evaluation not found",
					});

				const qData = await db
					.selectFrom("evaluations as e")
					.innerJoin("questions as q", "e.id", "q.evalId")
					.innerJoin("answers as a", "q.id", "a.questionId")
					.select([
						"q.id as questionId",
						"q.text as questionText",
						"q.type",
						"q.options",
						"q.correctOption",
						"a.id as answerId",
						"a.answerText",
						"a.selectedOption",
						"a.isCorrect",
						"a.score",
						"a.feedback",
					])
					.where("e.id", "=", evl.evalId)
					.orderBy("q.id", "asc")
					.execute();

				const lo = {
					id: evl.loId,
					name: evl.name,
					description: evl.description,
					lesson: evl.lesson,
				};

				const questions = qData.map((d) => ({
					id: d.questionId ?? -1,
					text: d.questionText,
					type: d.type,
					options: d.options,
					correctOption: d.correctOption,
					answerId: d.answerId,
					answerText:
						d.type === "short_answer"
							? d.answerText
							: (d.options?.[d.selectedOption ?? 0] ?? ""),
					selectedOption: d.selectedOption,
					isCorrect: d.isCorrect,
					score: d.score,
					feedback: d.feedback,
				}));

				return { questions, lo };
			},
		),

	answerQuestions: authedProcedure
		.input(
			z.array(
				z.object({
					questionId: z.number(),
					answer: z.string().nonempty(),
				}),
			),
		)
		.mutation(async ({ ctx: { session }, input: answers }) => {
			const evalIds = await db
				.selectFrom("questions as q")
				.innerJoin("evaluations as e", "q.evalId", "e.id")
				.select(["q.evalId", "e.userId"])
				.distinct()
				.where(
					"q.id",
					"in",
					answers.map((a) => a.questionId),
				)
				.execute();
			if (evalIds.length !== 1)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "All questions must be part of the same evaluation",
				});
			if (evalIds[0].userId !== session.userId)
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "You do not have permission to answer these questions",
				});

			const evalId = evalIds[0].evalId;
			const answerIds = await Promise.all(
				answers.map(async (answer) => {
					const question = await db
						.selectFrom("questions")
						.select(["type", "correctOption"])
						.where("id", "=", answer.questionId)
						.executeTakeFirst();
					if (!question)
						throw new TRPCError({
							code: "NOT_FOUND",
							message: `Question with ID ${answer.questionId} not found`,
						});

					let isCorrect: boolean | null = null;
					if (
						question.type === "multiple_choice" &&
						answer.answer !== undefined
					)
						isCorrect = +answer.answer === question.correctOption;

					await db
						.deleteFrom("answers")
						.where("questionId", "=", answer.questionId)
						.execute();
					const id = await db
						.insertInto("answers")
						.values({
							questionId: answer.questionId,
							userId: session.userId,
							answerText:
								question.type === "short_answer" ? answer.answer : null,
							selectedOption:
								question.type === "multiple_choice" ? +answer.answer : null,
							isCorrect,
							isComplete: true,
						})
						.returning("id")
						.executeTakeFirst()
						.then((r) => r?.id);
					if (!id)
						throw new TRPCError({
							code: "INTERNAL_SERVER_ERROR",
							message: "Failed to insert answer",
						});
					return id;
				}),
			);

			try {
				await Promise.all(answerIds.map((id) => getAnswerFeedback(id)));
			} catch (error) {
				notifyBugsnag("Error getting answer feedback:", error);
				throw new TRPCError({
					code: "INTERNAL_SERVER_ERROR",
					message: "Failed to get answer feedback",
				});
			}
			try {
				await createEvaluation(session, evalId);
			} catch (error) {
				notifyBugsnag("Error creating evaluation:", error);
				throw new TRPCError({
					code: "INTERNAL_SERVER_ERROR",
					message: "Failed to create evaluation",
				});
			}

			try {
				// if all learning objectives for this chapter are completed
				// queue a job to generate flashcards
				const evaluation = await db
					.selectFrom("evaluations as e")
					.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
					.innerJoin("chapters as c", "lo.chapterId", "c.id")
					.select(["lo.chapterId", "c.titleId"])
					.where("e.id", "=", evalId)
					.executeTakeFirst();

				if (evaluation) {
					const allCompleted = await checkAllLearningObjectivesCompleted(
						evaluation.chapterId,
						session.userId,
					);

					if (allCompleted) {
						const boss = await getBoss();
						await boss.send({
							name: "llm-queue",
							data: {
								query: "flashcards",
								chapterId: evaluation.chapterId,
								titleId: evaluation.titleId,
								userId: session.userId,
								timestamp: Date.now(),
							},
						});
					}
				}
			} catch (error) {
				notifyBugsnag("Error queueing flashcard generation:", error);
				// Don't throw - this shouldn't block the main mutation flow
			}

			// after answering questions, create a new lesson for the same learning objective
			// in case they want to study it again
			const loId = await db
				.selectFrom("evaluations as e")
				.select(["e.loId"])
				.where("e.id", "=", evalId)
				.executeTakeFirst()
				.then((r) => r?.loId);
			if (loId) {
				const boss = await getBoss();
				await boss.send({
					name: "llm-queue",
					data: {
						query: "lessons",
						loId,
						userId: session.userId,
						timestamp: Date.now(),
					},
				});
			}
		}),
	submitAnswersForStreaming: authedProcedure
		.input(
			z.array(
				z.object({
					questionId: z.number(),
					answer: z.string().nonempty(),
				}),
			),
		)
		.mutation(async ({ ctx: { session }, input: answers }) => {
			const evalIds = await db
				.selectFrom("questions as q")
				.innerJoin("evaluations as e", "q.evalId", "e.id")
				.select(["q.evalId", "e.userId"])
				.distinct()
				.where(
					"q.id",
					"in",
					answers.map((a) => a.questionId),
				)
				.execute();
			if (evalIds.length !== 1)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "All questions must be part of the same evaluation",
				});
			if (evalIds[0].userId !== session.userId)
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "You do not have permission to answer these questions",
				});

			const evalId = evalIds[0].evalId;

			// Create answer records immediately
			const answerIds = await Promise.all(
				answers.map(async (answer) => {
					const question = await db
						.selectFrom("questions")
						.select(["type", "correctOption"])
						.where("id", "=", answer.questionId)
						.executeTakeFirst();
					if (!question)
						throw new TRPCError({
							code: "NOT_FOUND",
							message: `Question with ID ${answer.questionId} not found`,
						});

					let isCorrect: boolean | null = null;
					if (
						question.type === "multiple_choice" &&
						answer.answer !== undefined
					)
						isCorrect = +answer.answer === question.correctOption;

					await db
						.deleteFrom("answers")
						.where("questionId", "=", answer.questionId)
						.execute();
					const id = db
						.insertInto("answers")
						.values({
							questionId: answer.questionId,
							userId: session.userId,
							answerText:
								question.type === "short_answer" ? answer.answer : null,
							selectedOption:
								question.type === "multiple_choice" ? +answer.answer : null,
							isCorrect,
							isComplete: isCorrect === true,
						})
						.returning("id")
						.executeTakeFirst()
						.then((r) => r?.id);
					if (!id)
						throw new TRPCError({
							code: "INTERNAL_SERVER_ERROR",
							message: "Failed to insert answer",
						});
					return id;
				}),
			);

			// Start background processing for feedback
			const boss = await getBoss();
			await boss.send({
				name: "llm-queue",
				data: {
					query: "feedback",
					evalId,
					answerIds,
					userId: session.userId,
					timestamp: Date.now(),
				},
			});

			return { evalId, answerIds };
		}),

	getFeedbackStatus: authedProcedure
		.input(
			z.object({
				titleSlug: z.string(),
				chapterSlug: z.string(),
				loSlug: z.string(),
			}),
		)
		.query(
			async ({
				ctx: { session },
				input: { titleSlug, chapterSlug, loSlug },
			}) => {
				const evl = await db
					.selectFrom("learningObjectives as lo")
					.innerJoin("chapters as c", "lo.chapterId", "c.id")
					.innerJoin("titles as t", "c.titleId", "t.id")
					.innerJoin("latestEvaluations as e", "lo.id", "e.loId")
					.select([
						"lo.id as loId",
						"lo.name",
						"lo.description",
						"e.id as evalId",
						"e.lesson",
						"e.gradedAt",
					])
					.where("lo.slug", "=", loSlug)
					.where("c.slug", "=", chapterSlug)
					.where("t.slug", "=", titleSlug)
					.where("e.userId", "=", session.userId)
					.orderBy("e.id", "desc")
					.limit(1)
					.executeTakeFirst();
				if (!evl)
					throw new TRPCError({
						code: "NOT_FOUND",
						message: "Evaluation not found",
					});

				const qData = await db
					.selectFrom("evaluations as e")
					.innerJoin("questions as q", "e.id", "q.evalId")
					.select([
						"q.id as questionId",
						"q.text as questionText",
						"q.type",
						"q.options",
						"q.correctOption",
					])
					.where("e.id", "=", evl.evalId)
					.orderBy("q.id", "asc")
					.execute();

				const lo = {
					id: evl.loId,
					name: evl.name,
					description: evl.description,
					lesson: evl.lesson,
				};

				const questions = qData.map((d) => ({
					id: d.questionId ?? -1,
					text: d.questionText,
					type: d.type,
					options: d.options,
					correctOption: d.correctOption,
				}));

				return { questions, lo, evalId: evl.evalId };
			},
		),

	feedbackSubscription: authedProcedure
		.input(
			z.object({
				evalId: z.number(),
			}),
		)
		.subscription(async function* ({
			ctx: { session },
			input: { evalId },
			signal,
		}) {
			const evaluation = await db
				.selectFrom("evaluations")
				.select(["userId"])
				.where("id", "=", evalId)
				.executeTakeFirst();
			if (!evaluation || evaluation.userId !== session.userId) {
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "You do not have access to this evaluation",
				});
			}

			const answers = await db
				.selectFrom("answers as a")
				.innerJoin("questions as q", "a.questionId", "q.id")
				.where("q.evalId", "=", evalId)
				.select([
					"a.id as answerId",
					"q.id as questionId",
					"q.type",
					"q.options",
					"isComplete",
					"isCorrect",
					"score",
					"feedback",
					"answerText",
					"selectedOption",
				])
				.execute();
			for (const answer of answers)
				yield {
					id: answer.answerId,
					questionId: answer.questionId,
					isComplete: answer.isComplete,
					isCorrect: answer.isCorrect,
					score: answer.score,
					feedback: answer.feedback,
					answerText:
						answer.type === "short_answer"
							? answer.answerText
							: (answer.options?.[answer.selectedOption ?? 0] ?? ""),
				};

			let incompleteQuestionIds = answers
				.filter((a) => !a.isComplete)
				.map((a) => a.questionId);
			if (incompleteQuestionIds.length === 0) return;

			const queue: Record<number, FeedbackUpdate> = {};
			const subscriber = await subscribeFeedbackUpdates(
				`feedback:${evalId}`,
				async (data) => {
					if (data.evalId !== evalId || data.userId !== session.userId) return;
					queue[data.answerId] = data;
				},
			);

			try {
				while (!signal?.aborted) {
					if (Object.keys(queue).length > 0) {
						const data = queue[Object.keys(queue)[0]];
						const key = Object.keys(queue)[0];
						const data = queue[key];
						delete queue[key];
						if (!data) continue;
						yield {
							id: data.answerId,
							questionId: data.questionId,
							isComplete: data.isComplete,
							score: data.score,
							feedback: data.feedback,
						};
						if (data.isComplete)
							incompleteQuestionIds = incompleteQuestionIds.filter(
								(a) => a !== data.questionId,
							);
						if (incompleteQuestionIds.length === 0) return;
					} else {
						await new Promise((resolve) => setTimeout(resolve, 50));
					}
				}
			} finally {
				await subscriber?.quit();
			}
		}),
});

export interface StreamedAnswer {
	id: number;
	questionId: number;
	isComplete: boolean;
	isCorrect: boolean;
	score: number;
	feedback: string;
	answerText: string;
}
