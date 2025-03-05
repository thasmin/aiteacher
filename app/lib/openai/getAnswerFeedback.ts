import openai from "./common";
import { zodResponseFormat } from "openai/helpers/zod";
import { z } from "zod";
import { getChapterContent, getSession } from "../utils";
import { sql } from "bun";
import { getCookie } from "@tanstack/react-start/server";

interface GetAnswer {
	answer_id: number;
	answer_text: string;
	lo_id: number;
	lo_name: string;
	lo_description: string;
	question_id: number;
	question_text: string;
	chapter_id: number;
	chapter_num: number;
	chapter_name: string;
	title_id: number;
	title_name: string;
	author: string;
}

const FeedbackEvent = z.object({
	feedback: z.object({
		score: z.number(),
		feedback: z.string(),
		nextSteps: z.array(z.string()),
	}),
});

export default async function getAnswerFeedback(answerId: number) {
	const session = await getSession(getCookie("aitSession"));
	if (!session) {
		console.error("cannot get answer feedback: No session found");
		return { answer: null, feedback: null };
	}
	const result: GetAnswer[] = await sql`
		SELECT a.id answer_id, a.text answer_text, q.id question_id, q.text question_text,
		lo.id lo_id, lo.name lo_name, lo.description lo_description, lo.chapter_id,
		c.num chapter_num, c.name chapter_name, t.id title_id, t.name title_name, t.author author
		FROM answers a
		JOIN questions q ON a.question_id = q.id
		JOIN learning_objectives lo on q.lo_id = lo.id
		JOIN chapters c ON lo.chapter_id = c.id
		JOIN titles t ON c.title_id = t.id
		WHERE a.id = ${answerId} and lo.user_id = ${session.userId}
	`;
	const data = result[0];
	if (!data) {
		console.error("No learning objective found");
		return null;
	}

	const chapterContent = await getChapterContent({
		titleId: data.title_id,
		num: data.chapter_num,
	});
	const completion = await openai.chat.completions.create({
		model: "gpt-4o-mini",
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
	// TODO: prevent score from changing if answer is the same?
	await sql`
		UPDATE answers SET
			score = ${parsed.data.feedback.score},
			feedback = ${parsed.data.feedback.feedback},
			next_steps = ${parsed.data.feedback.nextSteps}
		WHERE id = ${answerId}`;
	return {
		answerId: answerId,
		text: data.answer_text,
		...parsed.data.feedback,
	};
}
