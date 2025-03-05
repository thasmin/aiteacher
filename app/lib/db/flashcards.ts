import { getCookie } from "@tanstack/react-start/server";
import { sql } from "bun";
import { getSession } from "../utils";

export interface GetFlashcards {
	flashcardId: number;
	answerId: number;
	front: string;
	back: string;
}

export async function getDBFlashcards(answerId: number) {
	const result: GetFlashcards[] = await sql`
		SELECT a.id answer_id, f.id flashcard_id, f.answer_id, f.front, f.back
		FROM answers a
		JOIN flashcards f ON a.id = f.answer_id
		WHERE a.id = ${answerId}
	`;
	return result;
}

export async function updateDBFlashcards(
	answerId: number,
	flashcards: { front: string; back: string }[],
) {
	const session = await getSession(getCookie("aitSession"));
	if (!session) {
		console.error("cannot get flashcards: No session found");
		return { answer: null, flashcards: [] };
	}
	await sql.begin(async (tx) => {
		await tx`DELETE FROM flashcards WHERE answer_id = ${answerId}`;
		for (const flashcard of flashcards) {
			await tx`
				INSERT INTO flashcards(answer_id, user_id, front, back)
				VALUES(${answerId}, ${session.userId}, ${flashcard.front}, ${flashcard.back})`;
		}
	});
}
