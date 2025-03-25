import { getCookie } from "@tanstack/react-start/server";
import { sql } from "bun";
import { zodResponseFormat } from "openai/helpers/zod.mjs";
import { z } from "zod";
import { getSession } from "../utils";
import openai from "./common";
import type { AnswerFeedback } from "./getAnswerFeedback";

export default async function createEvaluation(
	evalId: number,
	answers: AnswerFeedback[],
) {
	const session = await getSession(getCookie("aitSession"));
	if (!session) throw new Error("createEvaluation: No user found");

	const chapters = await sql`
    SELECT c.num chapter_num, c.name chapter_name, t.id title_id, t.name title_name, author, lo.name lo_name, lo.description lo_description
    FROM evaluations e
    JOIN learning_objectives lo on e.lo_id = lo.id
    JOIN chapters c ON lo.chapter_id = c.id
    JOIN titles t ON c.title_id = t.id
    WHERE e.id = ${evalId}`;
	if (chapters.length === 0)
		throw new Error("createEvaluation: No chapter found");
	const chapter = chapters[0];

	const questions: {
		question_id: number;
		question_text: string;
		answer_id: number;
	}[] = await sql`
    SELECT q.id question_id, q.text question_text, a.id answer_id
    FROM questions q JOIN answers a ON q.id = a.question_id
    WHERE a.id IN ${sql(answers.map((a) => a.answerId))}`;
	if (questions.length !== answers.length)
		throw new Error("createEvaluation: At least one question not found");
	const content = answers
		.map((a) => ({
			...a,
			questionText: questions.find((q) => q.answer_id === a.answerId)
				?.question_text,
		}))
		.map((a) =>
			[
				`The student was asked ${a.questionText} and `,
				a.score === 100
					? "answered correctly"
					: a.score === 0
						? "answered incorrectly"
						: `got a score of ${a.score}`,
				a.score && a.score < 100 && a.feedback
					? ` and got the feedback "${a.feedback}"`
					: "",
				".",
			].join(" "),
		);
	console.log("content", content);

	const responseType = z.object({
		score: z.number(),
		nextSteps: z.array(z.string()),
	});
	const completion = await openai.chat.completions.create({
		model: "o3-mini",
		messages: [
			{
				role: "user",
				content: [
					`You're teaching chapter ${chapter.chapter_num} of ${chapter.title_name} by ${chapter.author}.\n`,
					`Your student is trying to learn the learning objective "${chapter.lo_name}"`,
					`which is defined as "${chapter.lo_description}".\n`,
					"They were asked some questions to test their knowledge of the learning objective.",
					...content,
					"Please give an score from 1 to 100 that represents their knowledge of the learning objective.",
					"This score will be turned into a grade.",
					"Then give them some next steps to improve their understanding of the learning objective.",
					"It is important that the next steps are distinct and actionable. Giving only one next step is acceptable.",
					"Assume the student has read the chapter and knows the content.",
				].join(" "),
			},
		],
		response_format: zodResponseFormat(responseType, "event"),
	});
	const message = completion.choices[0].message;
	const parsed = responseType.safeParse(JSON.parse(message.content ?? "{}"));
	if (!parsed.success) {
		console.error(parsed.error);
		return null;
	}
	await sql`
    UPDATE evaluations
    SET score = ${parsed.data.score}, next_steps = ${JSON.stringify(parsed.data.nextSteps)}
    WHERE id = ${evalId}`;
}
