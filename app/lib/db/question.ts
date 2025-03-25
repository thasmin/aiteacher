import { sql } from "bun";

interface DBQuestion {
	lo_id: number;
	lo_name: string;
	lo_description: string;
	chapter_id: number;
	question_id: number;
	question_text: string;
	question_type: "short_answer" | "multiple_choice";
	options: string[] | null;
	correct_option: number | null;
	answer_id: number | null;
	answer_text: string | null;
	selected_option: number | null;
	is_correct: boolean | null;
	feedback: string | null;
	score: number | null;
	chapter_num: number;
	chapter_name: string;
	title_id: number;
	title_name: string;
	author: string;
}

export async function getDBQuestions(loId: number) {
	const questions: DBQuestion[] = await sql`
		SELECT 
			lo.id lo_id, lo.name lo_name, lo.description lo_description, lo.chapter_id,
			q.id question_id, q.text question_text, q.type question_type, q.options, q.correct_option,
			a.id answer_id, a.answer_text, a.selected_option, a.is_correct, a.feedback, a.score,
			c.num chapter_num, c.name chapter_name, t.id title_id, t.name title_name, t.author author
		FROM learning_objectives lo
		LEFT JOIN evaluations e on lo.id = e.lo_id
		LEFT JOIN questions q ON e.id = q.eval_id
		LEFT JOIN answers a ON q.id = a.question_id
		JOIN chapters c ON lo.chapter_id = c.id
		JOIN titles t ON c.title_id = t.id
		WHERE lo.id = ${loId}
		ORDER BY q.id DESC, a.id DESC 
		LIMIT 1
	`;
	return questions;
}
