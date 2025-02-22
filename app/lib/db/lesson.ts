import { Database } from "bun:sqlite";

export interface GetLesson {
	answerId: number;
	answerText: string;
	score: number;
	feedback: string;
	nextSteps: string;
	questionId: number;
	questionText: string;
	loId: number;
	loName: string;
	loDescription: string;
	chapterId: number;
	chapterNum: number;
	chapterName: string;
	titleId: number;
	titleName: string;
	author: string;
	lessonId: number | null;
	lessonText: string | null;
}

export function getDBLesson(answerId: number, step: number) {
	const db = new Database("data/aiteacher.db", { strict: true });
	db.exec("PRAGMA journal_mode = WAL;");
	const sql = [
		"SELECT a.rowid answerId, a.text answerText, a.score, a.feedback, a.nextSteps,",
		"q.rowid questionId, q.text questionText,",
		"lo.rowid loId, lo.name loName, lo.description loDescription, lo.chapterId,",
		"c.num chapterNum, c.name chapterName, t.rowid titleId, t.name titleName, t.author author,",
		"l.rowid lessonId, l.text lessonText",
		"FROM answers a",
		"JOIN questions q ON a.questionId = q.rowid",
		"JOIN learningObjectives lo on q.loId = lo.rowid",
		"JOIN chapters c ON lo.chapterId = c.rowid",
		"JOIN titles t ON c.titleId = t.rowid",
		"LEFT JOIN lessons l ON a.rowid = l.answerId AND step = :step",
		"WHERE a.rowid = :answerId and a.userId = 1",
	].join(" ");
	return db
		.query<GetLesson, { answerId: number; step: number }>(sql)
		.get({ answerId: +answerId, step: +step });
}

export function updateDBLesson(answerId: number, step: number, text: string) {
	const db = new Database("data/aiteacher.db", { strict: true });
	db.exec("PRAGMA journal_mode = WAL;");
	return db
		.prepare(
			"INSERT INTO lessons(answerId, step, userId, text) VALUES(:answerId, :step, 1, :text)" +
				" ON CONFLICT(answerId, step, userId) DO UPDATE SET text = :text",
		)
		.run({ answerId, step, text });
}
