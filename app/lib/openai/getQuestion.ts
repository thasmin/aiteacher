import { zodResponseFormat } from "openai/helpers/zod";
import { z } from "zod";
import openai from "./common";
import { getChapterContent, getSession } from "../utils";
import { getCookie } from "@tanstack/react-start/server";
import { sql } from "bun";

interface Question {
	id: number;
	text: string;
}

const QuestionEvent = z.object({
	question: z.object({
		text: z.string(),
	}),
});

interface GetQuestion {
	lo_id: number;
	lo_name: string;
	lo_description: string;
	question_id: number;
	question_text: string;
	answer_id: number | null;
	feedback: string | null;
	score: number | null;
	chapter_id: number;
	chapter_num: number;
	chapter_name: string;
	title_id: number;
	title_name: string;
	author: string;
}

export default async function getQuestion(
	loId: number,
): Promise<Question | null> {
	const session = await getSession(getCookie("aitSession"));
	if (!session) {
		console.error("No session found");
		return null;
	}
	const questions: GetQuestion[] = await sql`
		SELECT lo.id lo_id, lo.name lo_name, lo.description lo_description, lo.chapter_id,
		q.id question_id, q.text question_text, a.id answer_id, a.feedback, a.score,
		c.num chapter_num, c.name chapter_name, t.id title_id, t.name title_name, t.author author
		FROM learning_objectives lo
		LEFT JOIN questions q ON lo.id = q.lo_id
		LEFT JOIN answers a ON q.id = a.question_id
		JOIN chapters c ON lo.chapter_id = c.id
		JOIN titles t ON c.title_id = t.id
		WHERE lo.id = ${loId} and lo.user_id = ${session.userId}
		ORDER BY q.id DESC, a.id DESC LIMIT 1
	`;
	const data = questions[0];
	if (!data) {
		console.error("No learning objective found");
		return null;
	}

	// the student needs to answer the question before getting a new one
	if (data.question_id && !data.score) {
		return { id: data.question_id, text: data.question_text };
	}

	const chapterContent = await getChapterContent({
		titleId: data.title_id,
		num: data.chapter_num,
	});
	const scoreMessage =
		data.score && data.feedback
			? `The student's last answer to a question for this learning objective received a score of ${data.score} and feedback of "${data.feedback}".`
			: "You don't know how much the student knows about this learning objective.";
	const content = [
		`You're teaching chapter ${data.chapter_num} of ${data.title_name} by ${data.author}.\n`,
		chapterContent ? `The content of the chapter is:\n${chapterContent}\n` : "",
		`Your student is trying to learn the learning objective "${data.lo_name}"`,
		`which is defined as "${data.lo_description}".`,
		scoreMessage,
		"What is a good question to ask them?",
	].join(" ");
	const completion = await openai.chat.completions.create({
		model: "gpt-4o-mini",
		messages: [{ role: "user", content }],
		response_format: zodResponseFormat(QuestionEvent, "event"),
	});
	const message = completion.choices[0].message;
	const parsed = QuestionEvent.safeParse(JSON.parse(message.content ?? "[]"));
	if (!parsed.success) {
		console.error(parsed.error);
		return null;
	}
	const insert: { id: number }[] = await sql`
		INSERT INTO questions(lo_id, user_id, text)
		VALUES(${data.lo_id}, 1, ${parsed.data.question.text}) RETURNING id
		`;
	return {
		id: insert[0].id,
		text: parsed.data.question.text,
	};
}
