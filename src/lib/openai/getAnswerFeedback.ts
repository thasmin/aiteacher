import { Database } from "bun:sqlite";
import openai from "./common";
import { zodResponseFormat } from "openai/helpers/zod";
import { z } from "zod";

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
	answerId: number,
): Promise<unknown | null> {
	const db = new Database("data/aiteacher.db", { strict: true });
	db.exec("PRAGMA journal_mode = WAL;");
	const data = db
		.query<GetAnswer, { answerId: number }>(
			[
				"SELECT a.rowid answerId, a.text answerText, q.rowid questionId, q.text questionText,",
				"lo.rowid loId, lo.name loName, lo.description loDescription, lo.chapterId,",
				"c.num chapterNum, c.name chapterName, t.name titleName, t.author author",
				"FROM answers a",
				"JOIN questions q ON a.questionId = q.rowid",
				"JOIN learningObjectives lo on q.loId = lo.rowid",
				"JOIN chapters c ON lo.chapterId = c.rowid",
				"JOIN titles t ON c.titleId = t.rowid",
				"WHERE a.rowid = :answerId and lo.userId = 1",
			].join(" "),
		)
		.get({ answerId });
	if (!data) {
		console.error("No learning objective found");
		return null;
	}
	console.log("data", data);

	const completion = await openai.chat.completions.create({
		model: "gpt-4o-mini",
		messages: [
			{
				role: "user",
				content: [
					`You're teaching chapter ${data.chapterNum} of ${data.titleName} by ${data.author}.`,
					`Your student is trying to learn the learning objective "${data.loName}"`,
					`which is defined as "${data.loDescription}".`,
					`They were asked the question "${data.questionText}"`,
					`They answered "${data.answerText}"`,
					"Please grade their answer using a score between 1 and 100, give them feedback,",
					"and give them some next steps to improve their understanding of the learning objective.",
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
	db.exec(
		"UPDATE answers SET score = ?, feedback = ?, nextSteps = ? WHERE rowid = ?",
		[
			parsed.data.feedback.score,
			parsed.data.feedback.feedback,
			JSON.stringify(parsed.data.feedback.nextSteps),
			answerId,
		],
	);

	return { answerId: answerId, text: data.answerText, ...parsed.data.feedback };
}
