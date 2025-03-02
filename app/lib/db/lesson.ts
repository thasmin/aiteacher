import { sql } from "bun";

export interface GetLesson {
	answer_id: number;
	answer_text: string;
	score: number;
	feedback: string;
	next_steps: string[];
	question_id: number;
	question_text: string;
	lo_id: number;
	lo_name: string;
	lo_description: string;
	chapter_id: number;
	chapter_num: number;
	chapter_name: string;
	title_id: number;
	title_name: string;
	author: string;
	lesson_id: number | null;
	lesson_text: string | null;
}

export async function getDBLesson(
	userId: number,
	answerId: number,
	step: number,
) {
	const result: GetLesson[] = await sql`
		SELECT a.id answer_id, a.text answer_text, a.score, a.feedback, a.next_steps,
		q.id question_id, q.text question_text,
		lo.id lo_id, lo.name lo_name, lo.description lo_description, lo.chapter_id,
		c.num chapter_num, c.name chapter_name, t.id title_id, t.name title_name, t.author author,
		l.id lesson_id, l.text lesson_text
		FROM answers a
		JOIN questions q ON a.question_id = q.id
		JOIN learning_objectives lo on q.lo_id = lo.id
		JOIN chapters c ON lo.chapter_id = c.id
		JOIN titles t ON c.title_id = t.id
		LEFT JOIN lessons l ON a.id = l.answer_id AND step = ${step}
		WHERE a.id = ${answerId} and a.user_id = ${userId}`;
	return result[0];
}

export async function updateDBLesson(
	userId: number,
	answerId: number,
	step: number,
	text: string,
) {
	const lookup: { id: number }[] =
		await sql`SELECT id FROM lessons WHERE answer_id = ${answerId} AND step = ${step} AND user_id = ${userId}`;
	if (lookup.length > 0) {
		await sql`UPDATE lessons SET text = ${text} WHERE id = ${lookup[0]}`;
		return lookup[0].id;
	}
	const insert: { id: number }[] = await sql`
		INSERT INTO lessons(answer_id, step, user_id, text) VALUES(${answerId}, ${step}, ${userId}, ${text})
		RETURNING id
	`;
	return insert[0].id;
}
