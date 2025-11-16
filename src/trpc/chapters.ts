import { TRPCError } from "@trpc/server";
import type { RedisClient } from "bun";
import { sql } from "kysely";
import * as z from "zod/v4";
import { trackAnalytics } from "../lib/analytics";
import db from "../lib/db/db";
import generateFlashcardsForTitle from "../lib/openai/generateFlashcardsForTitle";
import generateFlashcardsForUser from "../lib/openai/generateFlashcardsForUser";
import { getExistingFlashcards } from "../lib/openai/getFlashcards";
import operations from "../lib/openai/operations";
import {
	type ChapterCompletionUpdate,
	subscribeChapterCompletionUpdates,
} from "../lib/redis";
import {
	findActiveChapterReviewJob,
	queueChapterReviewJob,
} from "../workers/pgBoss";
import { adminProcedure, authedProcedure } from "./common";
import { createTRPCRouter } from "./init";

export async function checkAllLearningObjectivesCompleted(
	chapterId: number,
	userId: string,
): Promise<boolean> {
	const learningObjectives = await db
		.selectFrom("learningObjectives as lo")
		.leftJoin("evaluations as e", (join) =>
			join
				.onRef("e.loId", "=", "lo.id")
				.on("e.userId", "=", userId)
				.on("e.completedAt", "is not", null),
		)
		.where("lo.chapterId", "=", chapterId)
		.select(["lo.id", "e.completedAt"])
		.execute();

	return (
		learningObjectives.length > 0 &&
		learningObjectives.every((lo) => lo.completedAt !== null)
	);
}

export const chaptersRouter = createTRPCRouter({
	bySlug: authedProcedure
		.input(z.object({ titleSlug: z.string(), chapterSlug: z.string() }))
		.query(async ({ input: { titleSlug, chapterSlug } }) => {
			const chapter = await db
				.selectFrom("chapters as c")
				.innerJoin("titles as t", "c.titleId", "t.id")
				.select([
					"t.id as titleId",
					"t.slug as titleSlug",
					"t.name as titleName",
					"c.id as chapterId",
					"c.slug as chapterSlug",
					"c.num as chapterNum",
					"c.name as chapterName",
					"c.question",
				])
				.where("t.slug", "=", titleSlug)
				.where("c.slug", "=", chapterSlug)
				.executeTakeFirst();
			if (!chapter)
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Chapter not found",
				});
			return chapter;
		}),

	los: authedProcedure
		.input(z.object({ titleSlug: z.string(), chapterSlug: z.string() }))
		.query(async ({ ctx: { session }, input: { titleSlug, chapterSlug } }) => {
			// Check if chapter exists and user has access
			const chapterData = await db
				.selectFrom("chapters as c")
				.innerJoin("titles as t", "t.id", "c.titleId")
				.innerJoin("hasAccess as ha", (join) =>
					join
						.onRef("ha.chapterId", "=", "c.id")
						.on("ha.userId", "=", session.userId),
				)
				.select(["c.id as chapterId", "ha.hasAccess"])
				.where("c.slug", "=", chapterSlug)
				.where("t.slug", "=", titleSlug)
				.executeTakeFirst();

			if (!chapterData) return { status: "no-session" as const };
			if (!chapterData.hasAccess) return { status: "no-access" as const };

			const data = await db
				.selectFrom("chapters as c")
				.innerJoin("titles as t", "t.id", "c.titleId")
				.innerJoin("learningObjectives as lo", (join) =>
					join.onRef("lo.chapterId", "=", "c.id"),
				)
				.innerJoin("hasAccess as ha", (join) =>
					join
						.onRef("ha.chapterId", "=", "c.id")
						.on("ha.userId", "=", session.userId),
				)
				.leftJoin("evaluations as e", (join) =>
					join
						.onRef("e.loId", "=", "lo.id")
						.on("e.userId", "=", session.userId)
						.on("e.completedAt", "is not", null),
				)
				.select([
					"c.id as chapterId",
					"lo.id as loId",
					"lo.slug as loSlug",
					"lo.name as loName",
					"lo.description as loDescription",
					"e.completedAt",
					"ha.hasAccess",
				])
				.where("c.slug", "=", chapterSlug)
				.where("t.slug", "=", titleSlug)
				.orderBy("lo.id")
				.orderBy("e.id", "desc")
				.execute();
			if (!data[0].hasAccess) return { status: "no-access" as const };
			return {
				status: "success" as const,
				los: data.map((d) => ({
					id: d.loId,
					slug: d.loSlug,
					chapterId: d.chapterId,
					name: d.loName,
					description: d.loDescription,
					isCompleted: d.completedAt !== null,
				})),
			};
		}),

	flashcards: authedProcedure
		.input(z.object({ titleSlug: z.string(), chapterSlug: z.string() }))
		.query(async ({ ctx: { session }, input: { titleSlug, chapterSlug } }) => {
			const chapter = await db
				.selectFrom("chapters as c")
				.innerJoin("titles as t", "c.titleId", "t.id")
				.select([
					"t.id as titleId",
					"t.name as titleName",
					"c.id as id",
					"c.name as chapterName",
				])
				.where("t.slug", "=", titleSlug)
				.where("c.slug", "=", chapterSlug)
				.executeTakeFirst();

			if (!chapter)
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Chapter not found",
				});

			const learningObjectives = await db
				.selectFrom("learningObjectives as lo")
				.leftJoin("evaluations as e", (join) =>
					join
						.onRef("e.loId", "=", "lo.id")
						.on("e.userId", "=", session.userId)
						.on("e.completedAt", "is not", null),
				)
				.where("lo.chapterId", "=", chapter.id)
				.select(["lo.id", "e.completedAt"])
				.execute();
			const allLOsCompleted =
				learningObjectives.length > 0 &&
				learningObjectives.every((lo) => lo.completedAt !== null);
			if (allLOsCompleted) {
				const userFlashcards = await db
					.selectFrom("flashcards")
					.select(["id"])
					.where("chapterId", "=", chapter.id)
					.where("userId", "=", session.userId)
					.limit(1)
					.execute();
				if (userFlashcards.length === 0) {
					await generateFlashcardsForUser(
						chapter.titleId,
						chapter.id,
						session.userId,
					);
				}
			}

			const result = await getExistingFlashcards(chapter.id, session.userId);

			// Track flashcards viewed and reviewed events if user has flashcards
			if (result.flashcards.length > 0) {
				await trackAnalytics("flashcards_viewed", session.userId, {
					chapterId: chapter.id,
					titleId: chapter.titleId,
					flashcardCount: result.flashcards.length,
				});
				await trackAnalytics("flashcards_reviewed", session.userId, {
					chapterId: chapter.id,
					titleId: chapter.titleId,
					flashcardCount: result.flashcards.length,
				});
			}

			return {
				titleName: chapter.titleName,
				chapterName: chapter.chapterName,
				flashcards: result.flashcards,
				allLOsCompleted,
			};
		}),

	generateFlashcardsForTitle: adminProcedure
		.input(z.object({ titleSlug: z.string() }))
		.mutation(async ({ input: { titleSlug } }) => {
			return await generateFlashcardsForTitle(titleSlug);
		}),

	checkChapterReviewStatus: authedProcedure
		.input(z.object({ titleSlug: z.string(), chapterSlug: z.string() }))
		.query(async ({ ctx: { session }, input: { titleSlug, chapterSlug } }) => {
			// Get chapter info
			const chapter = await db
				.selectFrom("chapters as c")
				.innerJoin("titles as t", "c.titleId", "t.id")
				.select(["c.id", "c.name as chapterName", "t.name as titleName"])
				.where("t.slug", "=", titleSlug)
				.where("c.slug", "=", chapterSlug)
				.executeTakeFirstOrThrow();

			// Check for unfinished chapter review evaluation
			const unfinishedReview = await db
				.selectFrom("evaluations as e")
				.where("e.chapterId", "=", chapter.id)
				.where("e.loId", "is", null) // chapter review
				.where("e.userId", "=", session.userId)
				.where("e.completedAt", "is", null) // not completed
				.select("id")
				.executeTakeFirst();

			if (unfinishedReview) {
				return { status: "ready" as const, reviewEvalId: unfinishedReview.id };
			}

			// Check for active job
			const activeJob = await findActiveChapterReviewJob(
				chapter.id,
				session.userId,
			);

			if (activeJob) {
				return { status: "processing" as const, jobId: activeJob.id };
			}

			// Check if all learning objectives are completed
			const allCompleted = await checkAllLearningObjectivesCompleted(
				chapter.id,
				session.userId,
			);

			if (!allCompleted) {
				return { status: "not-ready" as const };
			}

			// Queue a new job
			const jobId = await queueChapterReviewJob(chapter.id, session.userId);

			return { status: "processing" as const, jobId };
		}),

	generateChapterReview: authedProcedure
		.input(z.object({ titleSlug: z.string(), chapterSlug: z.string() }))
		.mutation(
			async ({ ctx: { session }, input: { titleSlug, chapterSlug } }) => {
				// Get chapter and title info
				const chapter = await db
					.selectFrom("chapters as c")
					.innerJoin("titles as t", "c.titleId", "t.id")
					.select(["c.id", "c.name as chapterName", "t.name as titleName"])
					.where("t.slug", "=", titleSlug)
					.where("c.slug", "=", chapterSlug)
					.executeTakeFirstOrThrow();

				// check for unfinished chapter review evaluations
				const unfinishedReviewId = await db
					.selectFrom("evaluations as e")
					.where("e.chapterId", "=", chapter.id)
					.where("e.loId", "is", null) // chapter review
					.where("e.userId", "=", session.userId)
					.where("e.completedAt", "is", null) // not completed
					.select("id")
					.executeTakeFirst()
					.then((evl) => evl?.id);

				if (unfinishedReviewId) {
					return { reviewEvalId: unfinishedReviewId };
				}

				// Get all completed LO evaluations with their knowledge gaps and incorrect answers
				const completedEvaluations = await db
					.selectFrom("evaluations as e")
					.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
					.select(["e.id as evalId", "lo.name as loName", "e.knowledgeGap"])
					.where("lo.chapterId", "=", chapter.id)
					.where("e.userId", "=", session.userId)
					.where("e.completedAt", "is not", null)
					.execute();

				if (completedEvaluations.length === 0) {
					throw new TRPCError({
						code: "BAD_REQUEST",
						message: "No completed learning objectives found for this chapter",
					});
				}

				// Collect LO knowledge gaps
				const loKnowledgeGaps = completedEvaluations
					.map(
						(e) =>
							`${e.loName}: ${e.knowledgeGap || "No specific gaps identified"}`,
					)
					.join("\n\n");

				// Collect all incorrect answers from all evaluations
				const incorrectAnswers = await db
					.selectFrom("questions as q")
					.innerJoin("answers as a", "q.id", "a.questionId")
					.select([
						"q.text as questionText",
						"q.type",
						"a.answerText",
						"a.isCorrect",
					])
					.where(
						"q.evalId",
						"in",
						completedEvaluations.map((e) => e.evalId),
					)
					.where("a.isCorrect", "=", false)
					.execute();

				const incorrectAnswersText = incorrectAnswers
					.map((a) => {
						if (a.type === "multiple_choice") {
							return `Question: ${a.questionText}\nStudent answered incorrectly`;
						}
						return `Question: ${a.questionText}\nStudent's answer: ${a.answerText}`;
					})
					.join("\n\n");

				// Collect lesson click analytics to understand where student needed help
				const lessonClickEvents = await db
					.selectFrom("analyticsEvents")
					.select(["metadata"])
					.where("userId", "=", session.userId)
					.where("eventType", "=", "lesson_clicked")
					.where(
						sql`metadata->>'titleSlug'`,
						"=",
						titleSlug,
					)
					.where(
						sql`metadata->>'chapterSlug'`,
						"=",
						chapterSlug,
					)
					.execute();

				// Extract and aggregate lesson click patterns
				const lessonClickPatterns = lessonClickEvents
					.map((event) => {
						const metadata = event.metadata as {
							loSlug?: string | null;
							fromQuestion?: number;
							isReview?: boolean;
						};
						const loSlug = metadata.loSlug || "Unknown lesson";
						const questionNum = metadata.fromQuestion !== undefined
							? metadata.fromQuestion + 1
							: "unknown";
						return `Learning objective "${loSlug}": Student clicked back to lesson while on question ${questionNum}`;
					})
					.join("\n");

				// Generate chapter review lesson and questions
				const reviewContent = await operations.parse.chapterReviewContent({
					titleName: chapter.titleName,
					chapterName: chapter.chapterName,
					loKnowledgeGaps,
					incorrectAnswers:
						incorrectAnswersText || "No incorrect answers recorded",
					lessonClickPatterns: lessonClickPatterns || "No lesson click patterns recorded",
				});

				// Create chapter review evaluation (lo_id = NULL, chapter_id set)
				const reviewEvaluation = await db
					.insertInto("evaluations")
					.values({
						chapterId: chapter.id,
						loId: null, // NULL for chapter reviews
						userId: session.userId,
						lesson: reviewContent.lesson,
						knowledgeGap: reviewContent.overallGap,
						completedAt: null, // Not completed yet
					})
					.returning("id")
					.executeTakeFirstOrThrow();

				// Create questions for the review
				await Promise.all(
					reviewContent.multipleChoiceQuestions.map((q, index) =>
						db
							.insertInto("questions")
							.values({
								evalId: reviewEvaluation.id,
								loId: null,
								text: q.text,
								type: "multiple_choice",
								options: sql`(${JSON.stringify(q.options)})::jsonb`,
								correctOption: q.correctOption,
								num: index + 1,
							})
							.execute(),
					),
				);

				return { reviewEvalId: reviewEvaluation.id };
			},
		),

	getReviewQuestions: authedProcedure
		.input(z.object({ titleSlug: z.string(), chapterSlug: z.string() }))
		.query(async ({ ctx: { session }, input: { titleSlug, chapterSlug } }) => {
			// Get chapter info
			const chapter = await db
				.selectFrom("chapters as c")
				.innerJoin("titles as t", "c.titleId", "t.id")
				.select([
					"c.id as chapterId",
					"c.name as chapterName",
					"c.num as chapterNum",
					"t.name as titleName",
				])
				.where("c.slug", "=", chapterSlug)
				.where("t.slug", "=", titleSlug)
				.executeTakeFirst();

			if (!chapter) {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Chapter not found",
				});
			}

			// Get the latest chapter review evaluation for this user
			const evaluation = await db
				.selectFrom("evaluations as e")
				.select(["e.id", "e.lesson", "e.knowledgeGap"])
				.where("e.chapterId", "=", chapter.chapterId)
				.where("e.loId", "is", null) // Chapter reviews have null loId
				.where("e.userId", "=", session.userId)
				.orderBy("e.id", "desc")
				.limit(1)
				.executeTakeFirst();

			if (!evaluation) {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "No chapter review found. Please generate a review first.",
				});
			}

			// Get questions for this evaluation
			const questions = await db
				.selectFrom("questions as q")
				.select(["q.id", "q.text", "q.type", "q.options", "q.correctOption"])
				.where("q.evalId", "=", evaluation.id)
				.orderBy("q.num", "asc")
				.execute();

			return {
				evalId: evaluation.id,
				chapter: {
					name: chapter.chapterName,
					num: chapter.chapterNum,
				},
				titleName: chapter.titleName,
				lesson: evaluation.lesson,
				knowledgeGap: evaluation.knowledgeGap,
				questions: questions.map((q) => ({
					id: q.id,
					text: q.text,
					type: q.type,
					options: q.options,
					correctOption: q.correctOption,
				})),
			};
		}),

	getReviewFeedback: authedProcedure
		.input(z.object({ titleSlug: z.string(), chapterSlug: z.string() }))
		.query(async ({ ctx: { session }, input: { titleSlug, chapterSlug } }) => {
			// Get chapter info
			const chapter = await db
				.selectFrom("chapters as c")
				.innerJoin("titles as t", "c.titleId", "t.id")
				.select([
					"c.id as chapterId",
					"c.name as chapterName",
					"c.num as chapterNum",
					"t.name as titleName",
				])
				.where("c.slug", "=", chapterSlug)
				.where("t.slug", "=", titleSlug)
				.executeTakeFirst();

			if (!chapter) {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Chapter not found",
				});
			}

			// Get the latest chapter review evaluation
			const evaluation = await db
				.selectFrom("evaluations as e")
				.select(["e.id", "e.lesson", "e.knowledgeGap"])
				.where("e.chapterId", "=", chapter.chapterId)
				.where("e.loId", "is", null)
				.where("e.userId", "=", session.userId)
				.orderBy("e.id", "desc")
				.limit(1)
				.executeTakeFirst();

			if (!evaluation) {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "No chapter review found",
				});
			}

			// Get questions and answers
			const questionsWithAnswers = await db
				.selectFrom("questions as q")
				.leftJoin("answers as a", "q.id", "a.questionId")
				.select([
					"q.id",
					"q.text",
					"q.type",
					"q.options",
					"q.correctOption",
					"a.answerText",
					"a.isCorrect",
					"a.feedback",
				])
				.where("q.evalId", "=", evaluation.id)
				.orderBy("q.num", "asc")
				.execute();

			return {
				evalId: evaluation.id,
				chapter: {
					name: chapter.chapterName,
					num: chapter.chapterNum,
				},
				titleName: chapter.titleName,
				lesson: evaluation.lesson,
				knowledgeGap: evaluation.knowledgeGap,
				questions: questionsWithAnswers.map((q) => ({
					id: q.id,
					text: q.text,
					type: q.type,
					options: q.options,
					correctOption: q.correctOption,
					answerText: q.answerText,
					isCorrect: q.isCorrect,
					feedback: q.feedback,
				})),
			};
		}),

	completionFeedbackSubscription: authedProcedure
		.input(z.object({ chapterId: z.number() }))
		.subscription(async function* ({
			ctx: { session },
			input: { chapterId },
			signal,
		}) {
			if (chapterId === 0) return;
			let toSend: { knowledgeGap: string; isComplete: boolean } | null = null;
			let subscriber: RedisClient | null = null;

			try {
				subscriber = await subscribeChapterCompletionUpdates(
					session.userId,
					chapterId,
					// biome-ignore lint/suspicious/noAssignInExpressions: this is intentional and return value is not used
					(data) => (toSend = data),
				);

				while (!signal?.aborted) {
					if (toSend) yield toSend as ChapterCompletionUpdate;
					toSend = null;
					await new Promise((resolve) => setTimeout(resolve, 25));
				}
			} finally {
				subscriber?.close();
			}
		}),
});
