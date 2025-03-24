import { getCookie } from "@tanstack/react-start/server";
import { sql } from "bun";
import { zodResponseFormat } from "openai/helpers/zod";
import { z } from "zod";
import { getChapterContent, getSession } from "../utils";
import openai from "./common";

const FeedbackEvent = z.object({
	feedback: z.object({
		score: z.number(),
		feedback: z.string(),
		nextSteps: z.array(z.string()),
	}),
});

interface AnswerFeedback {
	answerId: number;
	text: string;
	score: number | null;
	feedback: string | null;
	nextSteps: string[];
}
export default async function getAnswerFeedback(
	answerId: number,
): Promise<AnswerFeedback | null> {
	const session = await getSession(getCookie("aitSession"));
	if (!session) {
		console.error("Cannot get answer feedback: No session found");
		return null;
	}

	const result = await sql`
		SELECT 
			a.id answer_id, a.answer_text, a.selected_option, a.is_correct,
			q.id question_id, q.text question_text, q.type question_type, q.options, q.correct_option,
			lo.id lo_id, lo.name lo_name, lo.description lo_description,
			c.num chapter_num, c.name chapter_name, t.id title_id, t.name title_name, t.author author
		FROM answers a
		JOIN questions q ON a.question_id = q.id
		JOIN learning_objectives lo ON q.lo_id = lo.id
		JOIN chapters c ON lo.chapter_id = c.id
		JOIN titles t ON c.title_id = t.id
		WHERE a.id = ${answerId} AND a.user_id = ${session.userId}
	`;

	if (!result[0]) {
		console.error("Answer not found");
		return null;
	}

	const data = result[0];
	let score: number | null = null;
	let feedback: string | null = null;
	let nextSteps: string[] | null = null;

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
			feedback = `Correct! You selected the right answer: "${selectedOption}".`;
		} else {
			const correctOption = data.options[data.correct_option];
			const selectedOption = data.options[data.selected_option];
			feedback = `Incorrect. You selected "${selectedOption}", but the correct answer is "${correctOption}".`;
		}

		const chapterContent = await getChapterContent({
			titleId: data.title_id,
			num: data.chapter_num,
		});
		const completion = await openai.chat.completions.create({
			model: "o3-mini",
			messages: [
				{
					role: "user",
					content: [
						`You're teaching chapter ${data.chapter_num} of ${data.title_name} by ${data.author}.\n`,
						chapterContent
							? `The content of the chapter is:\n${chapterContent}\n`
							: "",
						`Your student is trying to learn the learning objective "${data.lo_name}"`,
						`which is defined as "${data.lo_description}".\n`,
						`They were asked the multiple choice question: "${data.question_text}"\n`,
						`The options were: ${data.options.map((opt, i) => `Option ${i + 1}: ${opt}`).join("; ")}\n`,
						`They selected option ${data.selected_option + 1}: "${data.options[data.selected_option]}"\n`,
						`This answer was ${data.is_correct ? "correct" : "incorrect"}.\n`,
						"Please provide 1-3 actionable next steps to improve their understanding of the learning objective.",
						"These should be distinct and actionable learning activities.",
						"Assume the student has read the chapter and knows the content.",
					].join(" "),
				},
			],
			response_format: zodResponseFormat(FeedbackEvent, "event"),
		});

		const message = completion.choices[0].message;
		const parsed = FeedbackEvent.safeParse(JSON.parse(message.content ?? "[]"));
		if (parsed.success) {
			nextSteps = parsed.data.feedback.nextSteps;
		} else {
			console.error(parsed.error);
			nextSteps = ["Review the relevant section in the textbook."];
		}
	} else if (data.question_type === "short_answer" && data.answer_text) {
		const chapterContent = await getChapterContent({
			titleId: data.title_id,
			num: data.chapter_num,
		});
		const completion = await openai.chat.completions.create({
			model: "o3-mini",
			messages: [
				{
					role: "user",
					content: [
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
					].join(" "),
				},
			],
			response_format: zodResponseFormat(FeedbackEvent, "event"),
		});
		const message = completion.choices[0].message;
		const parsed = FeedbackEvent.safeParse(JSON.parse(message.content ?? "[]"));
		if (!parsed.success) {
			console.error(parsed.error);
			return null;
		}

		score = parsed.data.feedback.score;
		feedback = parsed.data.feedback.feedback;
		nextSteps = parsed.data.feedback.nextSteps;
	} else {
		console.error("Unable to determine question type or missing answer text");
		return null;
	}

	await sql`UPDATE answers SET score = ${score}, feedback = ${feedback}, next_steps = ${nextSteps} WHERE id = ${answerId}`;
	return {
		answerId: answerId,
		text: answerText,
		score,
		feedback,
		nextSteps,
	};
}
