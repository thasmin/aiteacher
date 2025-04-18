import { getCookie } from "@tanstack/react-start/server";
import { sql } from "bun";
import { z } from "zod";
import { getChapterContent, getSession } from "../utils";
import { callOpenAI } from "./common";

export interface AnswerFeedback {
	answerId: number;
	text: string;
	score: number | null;
	feedback: string | null;
}
export default async function getAnswerFeedback(
	answerId: number,
): Promise<AnswerFeedback> {
	const session = await getSession(getCookie("aitSession"));
	if (!session) throw new Error("Cannot get answer feedback: No session found");

	const result = await sql`
		SELECT 
			a.id answer_id, a.answer_text, a.selected_option, a.is_correct,
			q.id question_id, q.text question_text, q.type question_type, q.options, q.correct_option,
			lo.id lo_id, lo.name lo_name, lo.description lo_description,
			c.num chapter_num, c.name chapter_name, t.id title_id, t.name title_name, t.author author
		FROM answers a
		JOIN questions q ON a.question_id = q.id
		JOIN evaluations e on q.eval_id = e.id
		JOIN learning_objectives lo on e.lo_id = lo.id
		JOIN chapters c ON lo.chapter_id = c.id
		JOIN titles t ON c.title_id = t.id
		WHERE a.id = ${answerId} AND a.user_id = ${session.userId}
	`;

	if (!result[0]) throw new Error("Answer not found");

	const data = result[0];
	let score: number | null = null;
	let feedback: string | null = null;
	let answerText = data.answer_text;
	if (
		data.question_type === "multiple_choice" &&
		data.selected_option !== null
	) {
		answerText = `Option ${data.selected_option + 1}: ${data.options[data.selected_option]}`;
	}

	if (data.question_type === "multiple_choice" && data.is_correct !== null) {
		score = data.is_correct ? 100 : 0;
		if (data.is_correct) {
			const selectedOption = data.options[data.selected_option];
			feedback = "Correct! You selected the correct answer.";
		} else {
			const correctOption = data.options[data.correct_option];
			const selectedOption = data.options[data.selected_option];
			feedback = `Incorrect. You selected "${selectedOption}".`;
		}
	} else if (data.question_type === "short_answer" && data.answer_text) {
		const chapterContent = await getChapterContent({
			titleId: data.title_id,
			num: data.chapter_num,
		});
		const content = [
			`You're teaching chapter ${data.chapter_num} of ${data.title_name} by ${data.author}.\n`,
			chapterContent
				? `The content of the chapter is:\n${chapterContent}\n`
				: "",
			`Your student is trying to learn the learning objective "${data.lo_name}"`,
			`which is defined as "${data.lo_description}".\n`,
			`They were asked the question "${data.question_text}"\n`,
			`They answered "${data.answer_text}"\n`,
			"Please grade their answer using a score between 1 and 100, give them feedback,",
			"and give them some next steps to improve their understanding of the learning objective.",
			"It is important that the next steps are distinct and actionable. Giving only one next step is acceptable.",
			"Assume the student has read the chapter and knows the content.",
		].join(" ");
		const responseType = z.object({
			feedback: z.object({ score: z.number(), feedback: z.string() }),
		});
		const parsed = await callOpenAI(content, responseType, {
			userId: session.userId,
			queryKey: ["getAnswerFeedback", answerId],
		});
		score = parsed.feedback.score;
		feedback = parsed.feedback.feedback;
	} else {
		throw new Error("Unable to determine question type or missing answer text");
	}

	await sql`UPDATE answers SET score = ${score}, feedback = ${feedback} WHERE id = ${answerId}`;
	return {
		answerId: answerId,
		text: answerText,
		score,
		feedback,
	};
}
