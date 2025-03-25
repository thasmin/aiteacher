import { sql } from "bun";

interface GetAnswer {
	title_id: number;
	title_name: string;
	author: string;
	chapter_id: number;
	chapter_num: number;
	lo_id: number;
	lo_name: string;
	lo_description: string;
	question_id: number;
	question_text: string;
	answer_id: number;
	answer_text: string;
}

export const getAnswer = async (answerId: number) => {
	const result: GetAnswer[] = await sql`
		SELECT a.id answer_id, a.answer_text, q.id question_id, q.text question_text,
		lo.id lo_id, lo.name lo_name, lo.description lo_description, 
		c.id chapter_id, c.num chapter_num, t.id title_id, t.name title_name, author
		FROM answers a
		JOIN questions q ON a.question_id = q.id
		JOIN evaluations e on q.eval_id = e.lo_id
		JOIN learning_objectives lo on e.lo_id = lo.id
		JOIN chapters c ON lo.chapter_id = c.id
		JOIN titles t ON c.title_id = t.id
		WHERE a.id = ${answerId}`;
	if (!result[0]) return null;
	return {
		titleId: result[0].title_id,
		titleName: result[0].title_name,
		author: result[0].author,
		chapterId: result[0].chapter_id,
		chapterNum: result[0].chapter_num,
		loId: result[0].lo_id,
		loName: result[0].lo_name,
		loDescription: result[0].lo_description,
		questionId: result[0].question_id,
		questionText: result[0].question_text,
		answerId: result[0].answer_id,
		answerText: result[0].answer_text,
	};
};
