import { TRPCError } from "@trpc/server";
import { zodTextFormat } from "openai/helpers/zod";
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

	const result = await openai.responses.parse({
		model: "gpt-5-mini",
		input: `
You are preparing a student to take an exam on ${title.name}. You are an expert in this field.
We are focusing on the chapter called ${chapter.name} which is described as ${chapter.description}.
They have already completed their study of this chapter to their satisfaction, but they would like to review the material to make sure they have not forgotten anything.
There already are flashcards for all of the material in the chapter, but we would like to add some flashcards to reinforce the concepts that the student had trouble learning. 
For each flashcard, please add a brief justification about why this flashcard was included. This justification should be directed at the student.
Each side of the flashcard and the justification can only have markdown formatted text. Do not make the entirety of the text bold.
Here are the questions they had trouble with:
${wrongAnswerDescription}
		`,
		temperature: 0.7,
		text: {
			format: zodTextFormat(
				z.object({
					flashcards: z.array(
						z.object({
							front: z.string(),
							back: z.string(),
							justification: z.string(),
						}),
					),
				}),
				"personalized_flashcards",
			),
		},
	});

	const parsed = result.output_parsed;
	if (!parsed) {
		notifyBugsnag("generateFlashcardsForUser: No response from OpenAI");
		throw new Error("generateFlashcardsForUser: No response from OpenAI");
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
			if (titleData.length === 0) {
				notifyBugsnag("generateFlashcardsForTitle: No title found");
				return { status: "no-title" as const };
			}

			await db.transaction().execute(async (trx) => {
				await Promise.all(
					chapters.map(async (chapter) => {
						const result = await openai.responses.parse({
							model: "gpt-5-mini",
							input: `
You are preparing a student to take an exam on ${titleData[0].titleName}. You are an expert in this field.
The content has been divided into chapters to help the student focus on one subject at a time. The chapters are: ${titleData.map((t) => t.chapterName).join("\n")}.
We are focusing on the chapter called ${chapter.name} which is described as ${chapter.description}.
They have already completed their study of this chapter to their satisfaction, but they would like to review the material to make sure they have not forgotten anything.
Please create some flashcards that will ensure that they remember this material when they take the exam. The front of the flashcards should be similar to questions that are on the exam and the back should be the correct answer to that question. These flashcards should be comprehensive and cover everything on the exam that is related to this chapter.
Each side of the flashcard can only have markdown formatted text. Do not make all of the text bold.
							`,
							temperature: 0.7,
							text: {
								format: zodTextFormat(
									z.object({
										flashcards: z.array(
											z.object({
												front: z.string(),
												back: z.string(),
											}),
										),
									}),
									"general_flashcards",
								),
							},
						});

						const parsed = result.output_parsed;
						if (!parsed) {
							notifyBugsnag(
								"generateFlashcardsForTitle: No response from OpenAI",
							);
							throw new Error(
								"generateFlashcardsForTitle: No response from OpenAI",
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
