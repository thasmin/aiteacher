import { Database } from "bun:sqlite";

export interface GetFlashcards {
	flashcardId: number;
	answerId: number;
	front: string;
	back: string;
}

export function getDBFlashcards(answerId: number) {
	const db = new Database("data/aiteacher.db", { strict: true });
	db.exec("PRAGMA journal_mode = WAL;");
	const sql = [
		"SELECT a.rowid answerId, f.rowid flashcardId, f.answerId, f.front, f.back",
		"FROM answers a",
		"LEFT JOIN flashcards f ON a.rowid = f.answerId",
		"WHERE a.rowid = :answerId",
	].join(" ");
	const result = db
		.query<GetFlashcards, { answerId: number }>(sql)
		.all({ answerId });
	if (result.length === 1 && result[0].flashcardId === null) return [];
	return result;
}

export function updateDBFlashcards(
	answerId: number,
	flashcards: { front: string; back: string }[],
) {
	const db = new Database("data/aiteacher.db", { strict: true });
	db.exec("PRAGMA journal_mode = WAL;");
	const insert = db.prepare(
		"INSERT INTO flashcards(answerId, userId, front, back) VALUES(:answerId, 1, :front, :back)",
	);
	db.transaction((answerId, flashcards) => {
		db.exec("DELETE FROM flashcards WHERE answerId = ?", [answerId]);
		for (const flashcard of flashcards) {
			insert.run({ answerId, front: flashcard.front, back: flashcard.back });
		}
	})(answerId, flashcards);
}
