import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { notifyBugsnag } from "../../../postgres/utils";
import db from "../db/db";
import { publishFeedbackUpdate } from "../redis";
import { openai } from "./common";

interface AnswerFeedback {
	answerId: number;
	text: string;
	score: number | null;
	feedback: string | null;
}
export default async function getAnswerFeedback(
	answerId: number,
): Promise<AnswerFeedback> {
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
			"a.userId",
			"q.id as questionId",
			"q.text as questionText",
			"q.type as questionType",
			"q.options",
			"q.correctOption",
			"e.id as evalId",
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
		score = data.isCorrect ? 100 : 0;
		let streamedFeedback = "";

		if (!data.isCorrect) {
			try {
				await openai.responses
					.stream({
						model: "gpt-5-mini",
						input: `A student is preparing for a certification test on ${parameters.titleName}.
They are studying a chapter titled ${parameters.chapterName}.
Your student is trying to learn the learning objective "${parameters.loName}".
which is defined as "${parameters.loDescription}".
They were asked the question "${parameters.questionText}"
The options were: ${parameters.options}
They answered "${parameters.answerText}"
In twenty words or less, explain why their answer is correct or incorrect. Do not address the student or say that the answer is correct or incorrect, just explain why.`,
						stream: true,
						temperature: 0.7,
						text: {
							format: zodTextFormat(
								z.object({ feedback: z.string() }),
								"mc_question_feedback",
							),
						},
					})
					.on("response.refusal.done", (event) => {
						notifyBugsnag(
							`get-mc-question-feedback refusal for ${answerId}: ${event.refusal}`,
						);
					})
					.on("response.output_text.delta", (event) => {
						streamedFeedback += event.delta;
						db.updateTable("answers")
							.set({
								score: score,
								feedback: streamedFeedback,
								isComplete: false,
							})
							.where("id", "=", answerId)
							.execute()
							.then(() => {
								publishFeedbackUpdate(`feedback:${data.evalId}`, {
									evalId: data.evalId,
									userId: data.userId,
									answerId: data.answerId,
									questionId: data.questionId,
									feedback: streamedFeedback,
									score: score,
									isComplete: false,
									isCorrect: data.isCorrect,
								});
							})
							.catch((e) =>
								notifyBugsnag(
									`get-mc-question-feedback output_text.delta error streaming for ${answerId}:`,
									e,
								),
							);
					})
					.on("response.output_text.done", (event) => {
						db.updateTable("answers")
							.set({
								score: score,
								feedback: event.text,
								isComplete: true,
							})
							.where("id", "=", answerId)
							.execute()
							.then(() => {
								publishFeedbackUpdate(`feedback:${data.evalId}`, {
									evalId: data.evalId,
									userId: data.userId,
									answerId: data.answerId,
									questionId: data.questionId,
									feedback: event.text,
									score: score,
									isComplete: true,
									isCorrect: data.isCorrect,
								});
							})
							.catch((e) =>
								notifyBugsnag(
									`get-mc-question-feedback output_text.done error streaming for ${answerId}:`,
									e,
								),
							);
					})
					.finalResponse();
			} catch (error) {
				notifyBugsnag(`get-mc-question-feedback error for ${answerId}:`, error);
				throw error;
			}
		}

		feedback = streamedFeedback;
	} else if (data.questionType === "short_answer" && data.answerText) {
		try {
			const result = await openai.responses.parse({
				model: "gpt-5-mini",
				input: `
A student is preparing for a certification test on ${parameters.titleName}.
They are studying a chapter titled ${parameters.chapterName}.
Your student is trying to learn the learning objective "${parameters.loName}".
which is defined as "${parameters.loDescription}".
They were asked the question "${parameters.questionText}"
They answered "${parameters.answerText}"
Please grade their answer using a score between 1 and 100, give them feedback,
and give them some next steps to improve their understanding of the learning objective.
It is important that the next steps are distinct and actionable. Giving only one next step is acceptable.
Assume the student has read the chapter and knows the content.
				`,
				text: {
					format: zodTextFormat(
						z.object({
							score: z.number().min(0).max(100),
							feedback: z.string(),
						}),
						"answer_evaluation",
					),
				},
			});

			const content = result.output_parsed;
			if (!content) {
				notifyBugsnag("getAnswerFeedback: No response from OpenAI");
				throw new Error("getAnswerFeedback: No response from OpenAI");
			}

			score = content.score;
			feedback = content.feedback;

			publishFeedbackUpdate(`feedback:${data.evalId}`, {
				evalId: data.evalId,
				userId: data.userId,
				answerId: data.answerId,
				questionId: data.questionId,
				feedback: content.feedback,
				score: content.score,
				isComplete: true,
				isCorrect: data.isCorrect,
			});

			await db
				.updateTable("answers")
				.set({ score, feedback, isComplete: true })
				.where("id", "=", answerId)
				.execute();
		} catch (error) {
			notifyBugsnag(`get-short-answer-feedback error for ${answerId}:`, error);
			throw error;
		}
	} else {
		notifyBugsnag(
			"getAnswerFeedback: Unable to determine question type or missing answer text",
		);
		throw new Error(
			"getAnswerFeedback: Unable to determine question type or missing answer text",
		);
	}

	await db
		.updateTable("answers")
		.set({ isComplete: true })
		.where("id", "=", answerId)
		.execute();
	return {
		answerId: answerId,
		text: answerText ?? "",
		score,
		feedback,
	};
}
