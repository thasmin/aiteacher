import { Database } from "bun:sqlite";

interface GetAnswer {
	titleId: number;
	titleName: string;
	author: string;
	chapterId: number;
	chapterNum: number;
	loId: number;
	loName: string;
	loDescription: string;
	questionId: number;
	questionText: string;
	answerId: number;
	answerText: string;
}

export const getAnswer = async (answerId: number) => {
	const db = new Database("data/aiteacher.db", { strict: true });
	db.exec("PRAGMA journal_mode = WAL;");
	const sql = [
		"SELECT a.rowid answerId, a.text answerText, q.rowid questionId, q.text questionText,",
		"lo.rowid loId, lo.name loName, lo.description loDescription, ",
		"c.rowid chapterId, c.num chapterNum, t.rowid titleId, t.name titleName, author",
		"FROM answers a",
		"JOIN questions q ON a.questionId = q.rowid",
		"JOIN learningObjectives lo on q.loId = lo.rowid",
		"JOIN chapters c ON lo.chapterId = c.rowid",
		"JOIN titles t ON c.titleId = t.rowid",
		"WHERE a.rowid = :answerId",
	].join(" ");
	return db.query<GetAnswer, { answerId: number }>(sql).get({ answerId });
};
