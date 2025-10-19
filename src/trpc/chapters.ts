import { TRPCError } from "@trpc/server";
import type { RedisClient } from "bun";
import * as z from "zod/v4";
import { trackAnalytics } from "../lib/analytics";
import db from "../lib/db/db";
import generateChapterAssessment from "../lib/openai/generateChapterAssessment";
import generateFlashcardsForTitle from "../lib/openai/generateFlashcardsForTitle";
import generateFlashcardsForUser from "../lib/openai/generateFlashcardsForUser";
import { getExistingFlashcards } from "../lib/openai/getFlashcards";
import {
	type ChapterCompletionUpdate,
	subscribeChapterCompletionUpdates,
} from "../lib/redis";
import { adminProcedure, authedProcedure } from "./common";
import { createTRPCRouter } from "./init";

export async function checkAllLearningObjectivesCompleted(
	chapterId: number,
	userId: string,
): Promise<boolean> {
	const learningObjectives = await db
		.selectFrom("learningObjectives as lo")
		.leftJoin("latestEvaluations as e", (join) =>
			join.onRef("e.loId", "=", "lo.id").on("e.userId", "=", userId),
		)
		.where("lo.chapterId", "=", chapterId)
		.select(["lo.id", "e.score"])
		.execute();

	return (
		learningObjectives.length > 0 &&
		learningObjectives.every((lo) => lo.score !== null && lo.score >= 90)
	);
}

export const chaptersRouter = createTRPCRouter({
	bySlug: authedProcedure
		.input(z.object({ titleSlug: z.string(), chapterSlug: z.string() }))
		.query(async ({ ctx: { session }, input: { titleSlug, chapterSlug } }) => {
			const chapter = await db
				.selectFrom("chapters as c")
				.innerJoin("titles as t", "c.titleId", "t.id")
				.leftJoin("chapterAssessments as ca", (join) =>
					join
						.onRef("ca.chapterId", "=", "c.id")
						.on("ca.userId", "=", session.userId ?? ""),
				)
				.select([
					"t.id as titleId",
					"t.slug as titleSlug",
					"t.name as titleName",
					"c.id as chapterId",
					"c.slug as chapterSlug",
					"c.num as chapterNum",
					"c.name as chapterName",
					"c.question",
					"ca.score",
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
				.leftJoin("chapterAssessments as ca", (join) =>
					join
						.onRef("ca.chapterId", "=", "c.id")
						.on("ca.userId", "=", session.userId),
				)
				.select(["c.id as chapterId", "ha.hasAccess", "ca.id as assessmentId"])
				.where("c.slug", "=", chapterSlug)
				.where("t.slug", "=", titleSlug)
				.executeTakeFirst();

			if (!chapterData) return { status: "no-session" as const };
			if (!chapterData.hasAccess) return { status: "no-access" as const };

			// Check if we need assessment - only if no assessment exists AND no default content available
			if (!chapterData.assessmentId) {
				// Check if all learning objectives have default content
				const losWithDefaultContent = await db
					.selectFrom("learningObjectives as lo")
					.innerJoin("chapters as c", "lo.chapterId", "c.id")
					.innerJoin("titles as t", "c.titleId", "t.id")
					.leftJoin("questions as q", "q.loId", "lo.id")
					.select(["lo.id", "lo.defaultLesson", "q.id as questionId"])
					.where("c.slug", "=", chapterSlug)
					.where("t.slug", "=", titleSlug)
					.execute();

				const hasAnyDefaultContent = losWithDefaultContent.some(
					(lo) => lo.defaultLesson && lo.defaultLesson !== "" && lo.questionId,
				);

				if (!hasAnyDefaultContent) {
					return { status: "needs-assessment" as const };
				}
			}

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
				.leftJoin("latestEvaluations as e", (join) =>
					join
						.onRef("e.loId", "=", "lo.id")
						.on("e.userId", "=", session.userId),
				)
				.select([
					"c.id as chapterId",
					"lo.id as loId",
					"lo.slug as loSlug",
					"lo.name as loName",
					"lo.description as loDescription",
					"e.score",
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
					score: d.score,
				})),
			};
		}),

	gradeAssessment: authedProcedure
		.input(z.object({ chapterId: z.number(), answer: z.string() }))
		.mutation(async ({ ctx: { session }, input: { chapterId, answer } }) => {
			return generateChapterAssessment(session, chapterId, answer);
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
				.leftJoin("latestEvaluations as e", (join) =>
					join
						.onRef("e.loId", "=", "lo.id")
						.on("e.userId", "=", session.userId),
				)
				.where("lo.chapterId", "=", chapter.id)
				.select(["lo.id", "e.score"])
				.execute();
			const allLOsCompleted =
				learningObjectives.length > 0 &&
				learningObjectives.every((lo) => lo.score !== null && lo.score >= 90);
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

			// Track flashcards viewed event if user has flashcards
			if (result.flashcards.length > 0) {
				await trackAnalytics("flashcards_viewed", session.userId, {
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
