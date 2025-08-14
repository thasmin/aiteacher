import { TRPCError } from "@trpc/server";
import z from "zod";
import { notifyBugsnag } from "../../postgres/utils";
import db from "../lib/db/db";
import { openai } from "../lib/openai/common";
import generateChapterAssessment from "../lib/openai/generateChapterAssessment";
import { getExistingFlashcards } from "../lib/openai/getFlashcards";
import { adminProcedure, authedProcedure } from "./common";
import { createTRPCRouter } from "./init";

export async function generateFlashcardsForUser(
	titleId: number,
	chapterId: number,
	userId: string,
) {
	const wrongAnswersQuery = await db
		.selectFrom("evaluations as e")
		.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
		.innerJoin("questions as q", "q.evalId", "e.id")
		.innerJoin("answers as a", "a.questionId", "q.id")
		.where("lo.chapterId", "=", chapterId)
		.where("e.userId", "=", userId)
		.where("a.score", "<", 100)
		.select([
			"q.text",
			"q.type",
			"q.options",
			"q.correctOption",
			"a.selectedOption",
		]);
	const chapterQuery = db
		.selectFrom("chapters as c")
		.select(["c.name", "c.description"]);
	const titleQuery = db
		.selectFrom("titles as t")
		.select(["t.name"])
		.where("t.id", "=", titleId);
	const [wrongAnswers, chapter, title] = await Promise.all([
		wrongAnswersQuery.execute(),
		chapterQuery.executeTakeFirst(),
		titleQuery.executeTakeFirst(),
	]);
	if (wrongAnswers.length === 0) return;
	if (!chapter)
		throw new TRPCError({
			code: "NOT_FOUND",
			message: "Chapter not found",
		});
	if (!title)
		throw new TRPCError({
			code: "NOT_FOUND",
			message: "Title not found",
		});

	const wrongAnswerDescription = wrongAnswers
		.filter((wa) => wa.type === "multiple_choice")
		.map((wa) => {
			return `Question: ${wa.text}
			Correct Option: ${wa.options?.[wa.correctOption ?? 0]}
			Their Answer: ${wa.options?.[wa.selectedOption ?? 0]}`;
		})
		.join("\n\n");

	interface FlashcardResponse {
		flashcards: {
			front: string;
			back: string;
			justification: string;
		}[];
	}

	const result = await openai.chat.completions.create({
		model: "gpt-4o-mini",
		messages: [
			{
				role: "system",
				content: `You are creating personalized flashcards based on a student's wrong answers. You must respond with valid JSON in this exact format:
				{"flashcards": [{"front": "<question or term>", "back": "<answer or definition>", "justification": "<why this flashcard helps with their mistakes>"}]}
				
				Title: ${title?.name ?? ""}
				Chapter: ${chapter.name}
				Chapter Description: ${chapter.description}
				
				Student's Wrong Answers:
				${wrongAnswerDescription}
				
				Create 5-8 flashcards that specifically address the concepts the student got wrong. Each flashcard should help them understand the correct concepts and avoid similar mistakes.`,
			},
		],
		temperature: 0.7,
		response_format: { type: "json_object" },
	});

	const content = result.choices[0]?.message?.content;
	if (!content) {
		notifyBugsnag("generateFlashcardsForUser: No response from OpenAI");
		throw new Error("generateFlashcardsForUser: No response from OpenAI");
	}

	let parsed: FlashcardResponse;
	try {
		parsed = JSON.parse(content) as FlashcardResponse;
	} catch (error) {
		notifyBugsnag(
			"generateFlashcardsForUser: Invalid JSON response from OpenAI",
			error,
		);
		throw new Error(
			"generateFlashcardsForUser: Invalid JSON response from OpenAI",
		);
	}

	if (!parsed.flashcards) {
		notifyBugsnag("generateFlashcardsForUser: No flashcards in response");
		throw new Error("generateFlashcardsForUser: No flashcards in response");
	}

	await db.transaction().execute(async (trx) => {
		await trx
			.deleteFrom("flashcards")
			.where("chapterId", "=", chapterId)
			.where("userId", "=", userId)
			.execute();
		await Promise.all(
			parsed.flashcards.map((flashcard) =>
				trx
					.insertInto("flashcards")
					.values({
						chapterId,
						userId,
						front: flashcard.front,
						back: flashcard.back,
						justification: flashcard.justification,
					})
					.execute(),
			),
		);
	});
}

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
						3, //chapter.id,
						session.userId,
					);
				}
			}

			const result = await getExistingFlashcards(chapter.id, session.userId);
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

			interface FlashcardResponse {
				flashcards: {
					front: string;
					back: string;
				}[];
			}

			await db.transaction().execute(async (trx) => {
				await Promise.all(
					chapters.map(async (chapter) => {
						const result = await openai.chat.completions.create({
							model: "gpt-4o-mini",
							messages: [
								{
									role: "system",
									content: `You are creating general flashcards for a chapter. You must respond with valid JSON in this exact format:
									{"flashcards": [{"front": "<question or term>", "back": "<answer or definition>"}]}
									
									Title: ${titleData[0]?.titleName || ""}
									All Chapters: ${titleData.map((t) => t.chapterName).join("\n")}
									This Chapter: ${chapter.name}
									Chapter Description: ${chapter.description}
									
									Create 8-12 flashcards covering the key concepts, terms, and facts from this chapter. Make them comprehensive and educational.`,
								},
							],
							temperature: 0.7,
							response_format: { type: "json_object" },
						});

						const content = result.choices[0]?.message?.content;
						if (!content) {
							notifyBugsnag(
								"generateFlashcardsForTitle: No response from OpenAI",
							);
							throw new Error(
								"generateFlashcardsForTitle: No response from OpenAI",
							);
						}

						let parsed: FlashcardResponse;
						try {
							parsed = JSON.parse(content) as FlashcardResponse;
						} catch (error) {
							notifyBugsnag(
								"generateFlashcardsForTitle: Invalid JSON response from OpenAI",
								error,
							);
							throw new Error(
								"generateFlashcardsForTitle: Invalid JSON response from OpenAI",
							);
						}

						if (!parsed.flashcards) {
							notifyBugsnag(
								"generateFlashcardsForTitle: No flashcards in response",
							);
							throw new Error(
								"generateFlashcardsForTitle: No flashcards in response",
							);
						}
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
