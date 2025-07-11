import { TRPCError } from "@trpc/server";
import z from "zod";
import db from "../lib/db/db";
import { latitude } from "../lib/openai/common";
import generateChapterAssessment from "../lib/openai/generateChapterAssessment";
import { getExistingFlashcards } from "../lib/openai/getFlashcards";
import { adminProcedure, authedProcedure } from "./common";
import { createTRPCRouter } from "./init";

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
			const assessmentData = await db
				.selectFrom("chapters as c")
				.innerJoin("titles as t", "t.id", "c.titleId")
				.innerJoin("chapterAssessments as ca", (join) =>
					join
						.onRef("ca.chapterId", "=", "c.id")
						.on("ca.userId", "=", session.userId),
				)
				.select(["c.id as chapterId"])
				.where("c.slug", "=", chapterSlug)
				.where("t.slug", "=", titleSlug)
				.execute();
			if (!assessmentData[0]) return { status: "needs-assessment" as const };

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
			// Get chapter ID from slugs
			const chapter = await db
				.selectFrom("chapters as c")
				.innerJoin("titles as t", "c.titleId", "t.id")
				.select(["c.id as id", "c.name as chapterName", "t.name as titleName"])
				.where("t.slug", "=", titleSlug)
				.where("c.slug", "=", chapterSlug)
				.executeTakeFirst();

			if (!chapter)
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Chapter not found",
				});

			const result = await getExistingFlashcards(chapter.id, session.userId);
			return {
				titleName: chapter.titleName,
				chapterName: chapter.chapterName,
				flashcards: result.flashcards,
			};
		}),

	generateFlashcardsForTitle: adminProcedure
		.input(z.object({ titleSlug: z.string() }))
		.mutation(async ({ input: { titleSlug } }) => {
			const chapters = await db
				.selectFrom("chapters as c")
				.innerJoin("titles as t", "c.titleId", "t.id")
				.where("t.slug", "=", titleSlug)
				.where("c.id", "not in", (eb) =>
					eb
						.selectFrom("flashcards as f")
						.select("f.chapterId")
						.where("f.userId", "is", null),
				)
				.select(["c.id", "c.name", "c.description"])
				.execute();
			if (chapters.length === 0) {
				return { status: "no-chapters" as const };
			}

			const titleData = await db
				.selectFrom("titles as t")
				.innerJoin("chapters as c", "c.titleId", "t.id")
				.select(["t.name as titleName", "c.name as chapterName"])
				.where("t.slug", "=", titleSlug)
				.execute();

			interface FlashcardData {
				flashcards: {
					front: string;
					back: string;
				}[];
			}
			await db.transaction().execute(async (trx) => {
				await Promise.all(
					chapters.map(async (chapter) => {
						const result = await latitude.prompts.run(
							"generate-flashcards-for-chapter",
							{
								versionUuid: "128451c4-684d-4e58-a9d8-4e1568bb5753",
								parameters: {
									titleName: titleData[0]?.titleName || "",
									chapterNames: titleData.map((t) => t.chapterName).join("\n"),
									thisChapterName: chapter.name,
									thisChapterDescription: chapter.description,
								},
							},
						);
						const parsed =
							result?.response.streamType === "object"
								? (result.response.object as FlashcardData)
								: null;
						if (!parsed)
							throw new Error(
								"generateFlashcardsForTitle: No response from Latitude",
							);
						await Promise.all(
							parsed.flashcards.map((flashcard) =>
								trx
									.insertInto("flashcards")
									.values({
										chapterId: chapter.id,
										userId: null,
										front: flashcard.front,
										back: flashcard.back,
									})
									.execute(),
							),
						);
					}),
				);
			});
		}),
});
