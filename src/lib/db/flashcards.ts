import { notifyBugsnag } from "../../../postgres/utils";
import { getSession } from "../auth";
import db from "./db";

export interface GetFlashcards {
	flashcardId: number;
	answerId: number;
	front: string;
	back: string;
}

export async function getDBFlashcards(answerId: number) {
	const result = await db
		.selectFrom("answers as a")
		.innerJoin("flashcards as f", "a.id", "f.answerId")
		.select([
			"a.id as answerId",
			"f.id as flashcardId",
			"f.answerId",
			"f.front",
			"f.back",
		])
		.where("a.id", "=", answerId)
		.execute();

	return result as unknown as GetFlashcards[];
}

export async function updateDBFlashcards(
	answerId: number,
	flashcards: { front: string; back: string }[],
) {
	const session = await getSession();
	if (!session) {
		notifyBugsnag("cannot get flashcards: No session found");
		return { answer: null, flashcards: [] };
	}

	await db.transaction().execute(async (trx) => {
		await trx
			.deleteFrom("flashcards")
			.where("answerId", "=", answerId)
			.execute();

		if (flashcards.length > 0) {
			await trx
				.insertInto("flashcards")
				.values(
					flashcards.map((flashcard) => ({
						answerId,
						userId: session.userId,
						front: flashcard.front,
						back: flashcard.back,
					})),
				)
				.execute();
		}
	});
}
