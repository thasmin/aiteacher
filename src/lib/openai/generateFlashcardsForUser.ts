import db from "../db/db";
import operations from "./operations";

export default async function generateFlashcardsForUser(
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
	if (!chapter) throw new Error("generateFlashcardsForUser: Chapter not found");
	if (!title) throw new Error("generateFlashcardsForUser: Title not found");

	const wrongAnswerDescription = wrongAnswers
		.filter((wa) => wa.type === "multiple_choice")
		.map((wa) => {
			return `Question: ${wa.text}
			Correct Option: ${wa.options?.[wa.correctOption ?? 0]}
			Their Answer: ${wa.options?.[wa.selectedOption ?? 0]}`;
		})
		.join("\n\n");

	const parsed = await operations.parse.personalizedFlashcards({
		titleName: title.name,
		chapterName: chapter.name,
		chapterDescription: chapter.description,
		wrongAnswerDescription,
	});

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
