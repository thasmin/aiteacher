import { sql } from "bun";

export interface GetFlashcards {
	flashcardId: number;
	answerId: number;
	front: string;
	back: string;
}

export async function getDBFlashcards(answerId: number) {
	const result: GetFlashcards[] = await sql`
		SELECT a.id answerId, f.id flashcardId, f.answerId, f.front, f.back
		FROM answers a
		JOIN flashcards f ON a.id = f.answerId
		WHERE a.id = ${answerId}
	`;
	return result;
}

export async function updateDBFlashcards(
	userId: number,
	answerId: number,
	flashcards: { front: string; back: string }[],
) {
	await sql.begin(async (tx) => {
		await Promise.all([
			sql`DELETE FROM flashcards WHERE answerId = ${answerId}`,
			flashcards.map(
				(flashcard) => sql`
				INSERT INTO flashcards(answerId, userId, front, back)
				VALUES(${answerId}, ${userId}, ${flashcard.front}, ${flashcard.back})`,
			),
		]);
	});
}
