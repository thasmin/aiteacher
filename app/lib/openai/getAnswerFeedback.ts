import { z } from "zod";
import { getSession } from "../auth";
import db from "../db/db";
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
	const session = await getSession();
	if (!session) throw new Error("Cannot get answer feedback: No session found");

	const data = await db
		.selectFrom("answers as a")
		.innerJoin("questions as q", "a.questionId", "q.id")
		.innerJoin("evaluations as e", "q.evalId", "e.id")
		.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
		.innerJoin("chapters as c", "lo.chapterId", "c.id")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.select([
			"a.id as answerId",
			"a.answerText",
			"a.selectedOption",
			"a.isCorrect",
			"q.id as questionId",
			"q.text as questionText",
			"q.type as questionType",
			"q.options",
			"q.correctOption",
			"lo.id as loId",
			"lo.name as loName",
			"lo.description as loDescription",
			"c.id as chapterId",
			"c.num as chapterNum",
			"c.name as chapterName",
			"t.id as titleId",
			"t.name as titleName",
		])
		.where("a.id", "=", answerId)
		.where("a.userId", "=", session.userId)
		.executeTakeFirst();
	if (!data) throw new Error("Answer not found");

	let score: number | null = null;
	let feedback: string | null = null;
	let answerText = data.answerText;
	if (
		data.questionType === "multiple_choice" &&
		data.options &&
		data.selectedOption
	) {
		answerText = `Option ${data.selectedOption + 1}: ${data.options[data.selectedOption]}`;
	}

	if (data.questionType === "multiple_choice" && data.isCorrect !== null) {
		score = data.isCorrect ? 100 : 0;
		if (data.isCorrect && data.options && data.selectedOption) {
			const selectedOption = data.options[data.selectedOption];
			feedback = "Correct! You selected the correct answer.";
		} else if (data.options && data.correctOption && data.selectedOption) {
			const correctOption = data.options[data.correctOption];
			const selectedOption = data.options[data.selectedOption];
			feedback = `Incorrect. You selected "${selectedOption}".`;
		}
	} else if (data.questionType === "short_answer" && data.answerText) {
		const content = [
			`You're teaching chapter ${data.chapterNum} of ${data.titleName}\n`,
			`Your student is trying to learn the learning objective "${data.loName}"`,
			`which is defined as "${data.loDescription}".\n`,
			`They were asked the question "${data.questionText}"\n`,
			`They answered "${data.answerText}"\n`,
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

	await db
		.updateTable("answers")
		.set({
			score: score,
			feedback: feedback,
		})
		.where("id", "=", answerId)
		.execute();

	return {
		answerId: answerId,
		text: answerText ?? "",
		score,
		feedback,
	};
}
