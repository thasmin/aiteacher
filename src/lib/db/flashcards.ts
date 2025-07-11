import { notifyBugsnag } from "../../../postgres/utils";
import { getSession } from "../auth";
import db from "./db";

export async function getDBFlashcards(chapterId: number, userId: string) {
	return db
		.selectFrom("flashcards as f")
		.select([
			"f.id as flashcardId",
			"f.chapterId",
			"f.front",
			"f.back",
			"f.justification",
		])
		.where("f.chapterId", "=", chapterId)
		.where((eb) =>
			eb.or([eb("f.userId", "=", userId), eb("f.userId", "is", null)]),
		)
		.execute();
}

export async function updateDBFlashcards(
	chapterId: number,
	flashcards: { front: string; back: string }[],
	userId?: string,
) {
	const session = await getSession();
	if (!session) {
		notifyBugsnag("cannot get flashcards: No session found");
		return { chapter: null, flashcards: [] };
	}

	const actualUserId = userId || session.userId;

	await db.transaction().execute(async (trx) => {
		// Delete only flashcards for this user and chapter
		await trx
			.deleteFrom("flashcards")
			.where("chapterId", "=", chapterId)
			.where("userId", "=", actualUserId)
			.execute();

		if (flashcards.length > 0) {
			await trx
				.insertInto("flashcards")
				.values(
					flashcards.map((flashcard) => ({
						chapterId,
						userId: actualUserId,
						front: flashcard.front,
						back: flashcard.back,
					})),
				)
				.execute();
		}
	});
}
