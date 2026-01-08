import db from "../db/db";
import operations from "./operations";

export default async function generateFlashcardsForAlu(
	aluId: number,
	userId: string,
) {
	// Get ALU details with zone and title
	const aluQuery = db
		.selectFrom("alus as a")
		.innerJoin("zones as z", "a.zoneId", "z.id")
		.innerJoin("titles as t", "z.titleId", "t.id")
		.where("a.id", "=", aluId)
		.select([
			"a.name as aluName",
			"a.scenario",
			"a.coreConcepts",
			"a.keyLearningPoints",
			"t.name as titleName",
		]);

	// Get wrong answers for this user from the latest session
	const wrongAnswersQuery = db
		.selectFrom("aluSessions as s")
		.innerJoin("aluAnswers as ans", "ans.sessionId", "s.id")
		.innerJoin("aluQuestions as q", "ans.questionId", "q.id")
		.where("s.aluId", "=", aluId)
		.where("s.userId", "=", userId)
		.where("ans.isCorrect", "=", false)
		.orderBy("s.startedAt", "desc")
		.select([
			"q.text",
			"q.options",
			"q.correctOption",
			"ans.selectedOption",
		]);

	const [alu, wrongAnswers] = await Promise.all([
		aluQuery.executeTakeFirst(),
		wrongAnswersQuery.execute(),
	]);

	if (!alu) throw new Error("ALU not found");

	const wrongAnswerDescription =
		wrongAnswers.length > 0
			? wrongAnswers
					.map((wa) => {
						return `Question: ${wa.text}
Correct Option: ${wa.options[wa.correctOption]}
Their Answer: ${wa.options[wa.selectedOption]}`;
					})
					.join("\n\n")
			: "The student answered all questions correctly.";

	const parsed = await operations.parse.aluFlashcards({
		titleName: alu.titleName,
		aluName: alu.aluName,
		scenario: alu.scenario ?? "",
		coreConcepts: alu.coreConcepts.join(", "),
		keyLearningPoints: alu.keyLearningPoints.join("\n- "),
		wrongAnswerDescription,
	});

	await db.transaction().execute(async (trx) => {
		// Delete existing flashcards for this ALU and user
		await trx
			.deleteFrom("flashcards")
			.where("aluId", "=", aluId)
			.where("userId", "=", userId)
			.execute();

		// Insert new flashcards
		if (parsed.flashcards.length > 0) {
			await trx
				.insertInto("flashcards")
				.values(
					parsed.flashcards.map((flashcard) => ({
						aluId,
						chapterId: null,
						userId,
						front: flashcard.front,
						back: flashcard.back,
						justification: flashcard.justification,
					})),
				)
				.execute();
		}
	});
}
