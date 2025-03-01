import { sql } from "bun";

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
	const result: GetAnswer[] = await sql`
		SELECT a.id answerId, a.text answerText, q.id questionId, q.text questionText,
		lo.id loId, lo.name loName, lo.description loDescription, 
		c.id chapterId, c.num chapterNum, t.id titleId, t.name titleName, author
		FROM answers a
		JOIN questions q ON a.questionId = q.id
		JOIN learningObjectives lo on q.loId = lo.id
		JOIN chapters c ON lo.chapterId = c.id
		JOIN titles t ON c.titleId = t.id
		WHERE a.id = ${answerId}`;
	return result[0];
};
