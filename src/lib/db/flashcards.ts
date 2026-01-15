import db from "./db";

// ALU flashcard functions
export async function getAluFlashcards(aluId: number, userId: string) {
	return db
		.selectFrom("flashcards as f")
		.select([
			"f.id as flashcardId",
			"f.aluId",
			"f.front",
			"f.back",
			"f.justification",
		])
		.where("f.aluId", "=", aluId)
		.where((eb) =>
			eb.or([eb("f.userId", "=", userId), eb("f.userId", "is", null)]),
		)
		.execute();
}

export async function updateAluFlashcards(
	aluId: number,
	flashcards: { front: string; back: string; justification?: string }[],
	userId: string,
) {
	await db.transaction().execute(async (trx) => {
		// Delete only flashcards for this user and ALU
		await trx
			.deleteFrom("flashcards")
			.where("aluId", "=", aluId)
			.where("userId", "=", userId)
			.execute();

		if (flashcards.length > 0) {
			await trx
				.insertInto("flashcards")
				.values(
					flashcards.map((flashcard) => ({
						aluId,
						userId,
						front: flashcard.front,
						back: flashcard.back,
						justification: flashcard.justification ?? "",
					})),
				)
				.execute();
		}
	});
}
