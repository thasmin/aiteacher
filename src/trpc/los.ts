import { TRPCError } from "@trpc/server";
import { sql } from "kysely";
import * as z from "zod/v4";
import { log } from "../../postgres/utils";
import { trackAnalytics } from "../lib/analytics";
import db from "../lib/db/db";
import { type FeedbackUpdate, subscribeFeedbackUpdates } from "../lib/redis";
import {
	findActiveLessonsJob,
	findJob,
	queueEvaluationKnowledgeGapJob,
	queueFeedbackJob,
	queueLessonsJob,
} from "../workers/pgBoss";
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
						"c.id as chapterId",
						"c.name as chapterName",
						"c.num as chapterNum",
						"c.titleId",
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

				const evaluation = await db
					.selectFrom("evaluations as e")
					.select(["e.id", "e.lesson"])
					.where("e.userId", "=", session.userId)
					.where("e.loId", "=", lo.id)
					.orderBy("e.createdAt", "desc")
					.limit(1)
					.executeTakeFirst();
				if (!evaluation) {
					// Check if learning objective has default content
					const loWithDefaults = await db
						.selectFrom("learningObjectives")
						.where("id", "=", lo.id)
						.select(["defaultLesson"])
						.executeTakeFirstOrThrow();

					const defaultQuestions = await db
						.selectFrom("questions")
						.where("loId", "=", lo.id)
						.orderBy("type", "asc")
						.selectAll()
						.execute();

					if (
						loWithDefaults.defaultLesson === "" ||
						defaultQuestions.length === 0
					) {
						throw new TRPCError({
							code: "NOT_FOUND",
							message: "No default content found",
						});
					}

					// Create evaluation from default content
					const newEvaluation = await db
						.insertInto("evaluations")
						.values({
							loId: lo.id,
							chapterId: lo.chapterId,
							userId: session.userId,
							lesson: loWithDefaults.defaultLesson,
							knowledgeGap: null, // Will be set at completion time
							completedAt: null,
						})
						.returning(["id", "lesson"])
						.executeTakeFirstOrThrow();

					// Copy default questions to the new evaluation
					await Promise.all(
						defaultQuestions.map((q) =>
							db
								.insertInto("questions")
								.values({
									evalId: newEvaluation.id,
									loId: null, // Clear loId since it's now linked to evaluation
									text: q.text,
									type: q.type,
									options: q.options
										? sql`(${JSON.stringify(q.options)})::jsonb`
										: null,
									correctOption: q.correctOption,
								})
								.execute(),
						),
					);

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
						.where("q.evalId", "=", newEvaluation.id)
						.execute();

					// Track lesson started
					await trackAnalytics("lesson_started", session.userId, {
						loId: lo.id,
						chapterId: lo.chapterId,
						titleId: lo.titleId,
						evalId: newEvaluation.id,
					});

					// Check if this is the first time user has started this title
					const previousTitleActivity = await db
						.selectFrom("evaluations as e")
						.innerJoin("learningObjectives as lo2", "e.loId", "lo2.id")
						.innerJoin("chapters as c2", "lo2.chapterId", "c2.id")
						.select("e.id")
						.where("c2.titleId", "=", lo.titleId)
						.where("e.userId", "=", session.userId)
						.where("e.id", "!=", newEvaluation.id)
						.limit(1)
						.execute();

					if (previousTitleActivity.length === 0) {
						await trackAnalytics("title_started", session.userId, {
							titleId: lo.titleId,
						});
					}

					return {
						lo: { ...lo, lesson: newEvaluation.lesson },
						questions: data.map((d) => ({
							id: d.questionId,
							text: d.questionText,
							type: d.type,
							options: d.options,
							correctOption: d.correctOption,
						})),
					};
				}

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
				// find out whether these questions are the lo's default
				if (evaluation.lesson !== null && data.length > 0) {
					// Track lesson started
					await trackAnalytics("lesson_started", session.userId, {
						loId: lo.id,
						chapterId: lo.chapterId,
						titleId: lo.titleId,
						evalId: evaluation.id,
					});

					// Check if this is the first time user has started this title
					const previousTitleActivity = await db
						.selectFrom("evaluations as e")
						.innerJoin("learningObjectives as lo2", "e.loId", "lo2.id")
						.innerJoin("chapters as c2", "lo2.chapterId", "c2.id")
						.select("e.id")
						.where("c2.titleId", "=", lo.titleId)
						.where("e.userId", "=", session.userId)
						.where("e.id", "!=", evaluation.id)
						.limit(1)
						.execute();

					if (previousTitleActivity.length === 0) {
						await trackAnalytics("title_started", session.userId, {
							titleId: lo.titleId,
						});
					}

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
				}

				// make sure there is a job
				let activeJobId = await findActiveLessonsJob(
					lo.id,
					session.userId,
				).then((j) => j?.id ?? null);
				if (!activeJobId) {
					log(
						`queueing lesson generation for loId ${lo.id} user ${session.userId} because they were requested and missing and there was no job`,
					);
					activeJobId = await queueLessonsJob(lo.id, session.userId);
				}
				if (activeJobId === null)
					throw new TRPCError({
						code: "INTERNAL_SERVER_ERROR",
						message: "Failed to create lesson generation job",
					});
				const POLL_INTERVAL_MS = 500;
				const MAX_WAIT_MS = 30000; // 30 seconds
				const startTime = Date.now();
				while (
					(await findJob(activeJobId).then((j) => j?.state)) === "active"
				) {
					if (Date.now() - startTime > MAX_WAIT_MS) {
						throw new TRPCError({
							code: "INTERNAL_SERVER_ERROR",
							message:
								"Timed out waiting for lesson generation job to complete",
						});
					}
					await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
				}
				const lesson = await db
					.selectFrom("evaluations as e")
					.select(["lesson"])
					.where("loId", "=", lo.id)
					.where("userId", "=", session.userId)
					.orderBy("createdAt", "desc")
					.limit(1)
					.executeTakeFirstOrThrow()
					.then((r) => r.lesson);
				return { lo: { ...lo, lesson }, questions: [] };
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
					.innerJoin("evaluations as e", "lo.id", "e.loId")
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
					.where("e.completedAt", "is not", null)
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
					feedback: d.feedback,
				}));

				return { questions, lo };
			},
		),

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
				.select(["q.evalId", "e.loId"])
				.distinct()
				.where(
					"q.id",
					"in",
					answers.map((a) => a.questionId),
				)
				.where("e.userId", "=", session.userId)
				.execute();
			if (evalIds.length !== 1)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "All questions must be part of the same evaluation",
				});

			const { evalId, loId } = evalIds[0];

			if (!evalId)
				throw new TRPCError({
					code: "INTERNAL_SERVER_ERROR",
					message: "Evaluation ID is missing",
				});

			// mark this evaluation as completed
			await db
				.updateTable("evaluations")
				.set({ completedAt: new Date() })
				.where("id", "=", evalId)
				.execute();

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

			// Generate knowledge gap from incorrect answers
			await queueEvaluationKnowledgeGapJob(evalId, session.userId);

			// Get chapter and title context
			let context: { chapterId: number; titleId: number };
			if (loId !== null) {
				// For LO evaluations
				context = await db
					.selectFrom("learningObjectives as lo")
					.innerJoin("chapters as c", "lo.chapterId", "c.id")
					.select(["c.id as chapterId", "c.titleId"])
					.where("lo.id", "=", loId)
					.executeTakeFirstOrThrow();
			} else {
				// For chapter reviews
				context = await db
					.selectFrom("evaluations as e")
					.innerJoin("chapters as c", "e.chapterId", "c.id")
					.select(["c.id as chapterId", "c.titleId"])
					.where("e.id", "=", evalId)
					.executeTakeFirstOrThrow();
			}

			// Track lesson_completed for both LO evaluations and chapter reviews
			await trackAnalytics("lesson_completed", session.userId, {
				evalId,
				loId: loId ?? undefined,
				chapterId: context.chapterId,
				titleId: context.titleId,
			});

			// Track chapter and title completion (only for LO evaluations, not chapter reviews)
			if (loId !== null) {
				// Check if all LOs in chapter are completed
				const loStats = await db
					.selectFrom("learningObjectives as lo")
					.leftJoin("evaluations as e", (join) =>
						join
							.onRef("e.loId", "=", "lo.id")
							.on("e.userId", "=", session.userId),
					)
					.select(({ fn }) => [
						fn.countAll().as("totalLos"),
						fn
							.count("e.id")
							.filterWhere("e.completedAt", "is not", null)
							.as("completedLos"),
					])
					.where("lo.chapterId", "=", context.chapterId)
					.where("lo.deleted", "=", false)
					.where("e.completedAt", "is not", null)
					.executeTakeFirst();

				const isChapterCompleted =
					loStats &&
					Number(loStats.totalLos) > 0 &&
					Number(loStats.completedLos) === Number(loStats.totalLos);

				if (isChapterCompleted) {
					// Check if chapter_completed event was already tracked
					const existingChapterEvent = await db
						.selectFrom("analyticsEvents")
						.select("id")
						.where("userId", "=", session.userId)
						.where("eventType", "=", "chapter_completed")
						.where(
							sql<boolean>`metadata @> ${JSON.stringify({ chapterId: context.chapterId })}::jsonb`,
						)
						.executeTakeFirst();

					if (!existingChapterEvent) {
						await trackAnalytics("chapter_completed", session.userId, {
							chapterId: context.chapterId,
							titleId: context.titleId,
						});
					}

					// Check if title is completed
					const titleStats = await db
						.selectFrom("chapters as c")
						.leftJoin("learningObjectives as lo", "c.id", "lo.chapterId")
						.leftJoin("evaluations as e", (join) =>
							join
								.onRef("e.loId", "=", "lo.id")
								.on("e.userId", "=", session.userId),
						)
						.select(({ fn }) => [
							fn.countAll().as("totalChapters"),
							fn
								.count("e.id")
								.filterWhere("e.completedAt", "is not", null)
								.as("completedChapters"),
						])
						.where("c.titleId", "=", context.titleId)
						.where("lo.deleted", "=", false)
						.where("e.completedAt", "is not", null)
						.groupBy("c.id")
						.having(({ fn, eb }) =>
							eb(
								fn.count("lo.id"),
								"=",
								fn.count("e.id").filterWhere("e.completedAt", "is not", null),
							),
						)
						.execute();

					const totalChapters = await db
						.selectFrom("chapters")
						.select(({ fn }) => fn.countAll().as("count"))
						.where("titleId", "=", context.titleId)
						.executeTakeFirstOrThrow();

					const isTitleCompleted =
						Number(totalChapters.count) > 0 &&
						titleStats.length === Number(totalChapters.count);

					if (isTitleCompleted) {
						// Check if title_completed event was already tracked
						const existingTitleEvent = await db
							.selectFrom("analyticsEvents")
							.select("id")
							.where("userId", "=", session.userId)
							.where("eventType", "=", "title_completed")
							.where(
								sql<boolean>`metadata @> ${JSON.stringify({ titleId: context.titleId })}::jsonb`,
							)
							.executeTakeFirst();

						if (!existingTitleEvent) {
							await trackAnalytics("title_completed", session.userId, {
								titleId: context.titleId,
							});
						}
					}
				}
			}

			// Start background processing for feedback
			await queueFeedbackJob(
				evalId,
				answerIds.filter((a) => a !== undefined),
				session.userId,
			);

			// if any multiple choice answers are incorrect, start a lessons job
			// (only for LO evaluations, not chapter reviews)
			const questions = await db
				.selectFrom("questions")
				.select(["id", "type", "correctOption"])
				.where("evalId", "=", evalId)
				.execute();
			const hasIncorrectAnswers = answers.some((a) => {
				const q = questions.find((q) => q.id === a.questionId);
				return q?.type === "multiple_choice" && +a.answer !== q.correctOption;
			});
			if (hasIncorrectAnswers && loId !== null) {
				queueLessonsJob(loId, session.userId);
			}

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
					.innerJoin("evaluations as e", "lo.id", "e.loId")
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

			const queue = new Map<number, FeedbackUpdate>();
			const subscriber = await subscribeFeedbackUpdates(
				`feedback:${evalId}`,
				async (data) => {
					if (data.evalId !== evalId || data.userId !== session.userId) return;
					queue.set(data.questionId, data);
				},
			);

			try {
				while (!signal?.aborted) {
					for (const data of queue.values()) {
						yield {
							id: data.answerId,
							questionId: data.questionId,
							isComplete: data.isComplete,

							feedback: data.feedback,
						};
						if (data.isComplete)
							incompleteQuestionIds = incompleteQuestionIds.filter(
								(a) => a !== data.questionId,
							);
						if (incompleteQuestionIds.length === 0) return;
					}
					queue.clear();
					await new Promise((resolve) => setTimeout(resolve, 50));
				}
			} finally {
				subscriber?.close();
			}
		}),
});

export interface StreamedAnswer {
	id: number;
	questionId: number;
	isComplete: boolean;
	isCorrect: boolean;
	feedback: string;
	answerText: string;
}
