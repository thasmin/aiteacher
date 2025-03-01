import openai from "./common";
import { zodResponseFormat } from "openai/helpers/zod";
import { z } from "zod";
import { getChapterContent } from "../utils";
import { sql } from "bun";

interface GetAnswer {
	answerId: number;
	answerText: string;
	loId: number;
	loName: string;
	loDescription: string;
	questionId: number;
	questionText: string;
	chapterId: number;
	chapterNum: number;
	chapterName: string;
	titleId: number;
	titleName: string;
	author: string;
}

const FeedbackEvent = z.object({
	feedback: z.object({
		score: z.number(),
		feedback: z.string(),
		nextSteps: z.array(z.string()),
	}),
});

export default async function getAnswerFeedback(
	userId: number,
	answerId: number,
) {
	const result: GetAnswer[] = await sql`
		SELECT a.id answerId, a.text answerText, q.id questionId, q.text questionText,
		lo.id loId, lo.name loName, lo.description loDescription, lo.chapterId,
		c.num chapterNum, c.name chapterName, t.id titleId, t.name titleName, t.author author
		FROM answers a
		JOIN questions q ON a.questionId = q.id
		JOIN learningObjectives lo on q.loId = lo.id
		JOIN chapters c ON lo.chapterId = c.id
		JOIN titles t ON c.titleId = t.id
		WHERE a.id = ${answerId} and lo.userId = ${userId}
	`;
	const data = result[0];
	if (!data) {
		console.error("No learning objective found");
		return null;
	}

	const chapterContent = await getChapterContent({
		titleId: data.titleId,
		num: data.chapterNum,
	});
	const completion = await openai.chat.completions.create({
		model: "gpt-4o-mini",
		messages: [
			{
				role: "user",
				content: [
					`You're teaching chapter ${data.chapterNum} of ${data.titleName} by ${data.author}.\n`,
					chapterContent
						? `The content of the chapter is:\n${chapterContent}\n`
						: "",
					`Your student is trying to learn the learning objective "${data.loName}"`,
					`which is defined as "${data.loDescription}".\n`,
					`They were asked the question "${data.questionText}"\n`,
					`They answered "${data.answerText}"\n`,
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
			nextSteps = ${parsed.data.feedback.nextSteps}
		WHERE id = ${answerId}`;
	return { answerId: answerId, text: data.answerText, ...parsed.data.feedback };
}
