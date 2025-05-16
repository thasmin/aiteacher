import { getSession } from "../auth";
import db from "../db/db";
import { latitude } from "./common";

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

	const parameters = {
		titleName: data.titleName,
		chapterName: data.chapterName,
		loName: data.loName,
		loDescription: data.loDescription,
		questionText: data.questionText,
		options: data.options?.join("\n"),
		answerText:
			data.questionType === "multiple_choice"
				? data.options?.[data.selectedOption ?? 0]
				: data.answerText,
	};
	if (data.questionType === "multiple_choice" && data.isCorrect !== null) {
		const result = await latitude.prompts.run("get-mc-question-feedback", {
			parameters,
		});
		score = data.isCorrect ? 100 : 0;
		feedback = result?.response.text ?? "";
	} else if (data.questionType === "short_answer" && data.answerText) {
		const result = await latitude.prompts.run("get-answer-feedback", {
			parameters,
		});
		const parsed =
			result?.response.streamType === "object"
				? (result.response.object as { score: number; feedback: string })
				: null;
		if (!parsed)
			throw new Error("getAnswerFeedback: No response from Latitude");
		score = parsed.score;
		feedback = parsed.feedback;
	} else {
		throw new Error("Unable to determine question type or missing answer text");
	}

	await db
		.updateTable("answers")
		.set({ score: score, feedback: feedback })
		.where("id", "=", answerId)
		.execute();
	return {
		answerId: answerId,
		text: answerText ?? "",
		score,
		feedback,
	};
}
