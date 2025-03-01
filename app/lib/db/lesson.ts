import { sql } from "bun";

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

export async function getDBLesson(
	userId: number,
	answerId: number,
	step: number,
) {
	const result: GetLesson[] = await sql`
		SELECT a.id answerId, a.text answerText, a.score, a.feedback, a.nextSteps,
		q.id questionId, q.text questionText,
		lo.id loId, lo.name loName, lo.description loDescription, lo.chapterId,
		c.num chapterNum, c.name chapterName, t.id titleId, t.name titleName, t.author author,
		l.id lessonId, l.text lessonText
		FROM answers a
		JOIN questions q ON a.questionId = q.id
		JOIN learningObjectives lo on q.loId = lo.id
		JOIN chapters c ON lo.chapterId = c.id
		JOIN titles t ON c.titleId = t.id
		LEFT JOIN lessons l ON a.id = l.answerId AND step = ${step}
		WHERE a.id = ${answerId} and a.userId = ${userId}`;
	return result[0];
}

export async function updateDBLesson(
	userId: number,
	answerId: number,
	step: number,
	text: string,
) {
	const lookup: { id: number }[] =
		await sql`SELECT id FROM lessons WHERE answerId = ${answerId} AND step = ${step} AND userId = ${userId}`;
	if (lookup.length > 0) {
		await sql`UPDATE lessons SET text = ${text} WHERE id = ${lookup[0]}`;
		return lookup[0].id;
	}
	const insert: { id: number }[] = await sql`
		INSERT INTO lessons(answerId, step, userId, text) VALUES(${answerId}, ${step}, ${userId}, ${text})
		RETURNING id
	`;
	return insert[0].id;
}
