import { getCookie } from "@tanstack/react-start/server";
import { sql } from "bun";
import { getUser } from "../utils";
import { generateQuestions } from "./getQuestion";

interface QuestionData {
	lo_id: number;
	lo_name: string;
	lo_description: string;
	chapter_id: number;
	question_count: number;
	chapter_num: number;
	chapter_name: string;
	title_id: number;
	title_name: string;
	author: string;
}

export default async function recreateQuestions(evalId: number) {
	const user = await getUser(getCookie("aitSession"));
	if (user?.role !== "admin")
		throw new Error("Cannot recreate questions: not admin");

	const questions: QuestionData[] = await sql`
		SELECT 
			lo.id lo_id, lo.name lo_name, lo.description lo_description, lo.chapter_id,
			(SELECT COUNT(1) FROM questions WHERE eval_id = e.id) question_count,
			c.num chapter_num, c.name chapter_name, t.id title_id, t.name title_name, t.author author
		FROM evaluations e
		JOIN learning_objectives lo ON lo.id = e.lo_id
		JOIN chapters c ON lo.chapter_id = c.id
		JOIN titles t ON c.title_id = t.id
		WHERE e.id = ${evalId}
	`;
	if (!questions[0])
		throw new Error("Cannot recreate questions: no eval found");
	await sql`DELETE FROM questions WHERE eval_id = ${evalId}`;
	return generateQuestions(evalId, {
		...questions[0],
		score: null,
		feedback: null,
	});
}
