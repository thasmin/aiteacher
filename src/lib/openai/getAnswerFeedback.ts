import { notifyBugsnag } from "../../../postgres/utils";
import db from "../db/db";
import { publishFeedbackUpdate } from "../redis";
import operations from "./operations";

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
		options: data.options?.join("\n") ?? "",
		answerText:
			data.questionType === "multiple_choice"
				? (data.options?.[data.selectedOption ?? 0] ?? "")
				: (data.answerText ?? ""),
	};
	if (data.questionType === "multiple_choice" && data.isCorrect !== null) {
		score = data.isCorrect ? 100 : 0;
		let streamedFeedback = "";

		if (!data.isCorrect) {
			try {
				await operations.stream.multipleChoiceFeedback(parameters, {
					onDelta: (delta) => {
						streamedFeedback += delta;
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
					},
					onComplete: (fullText) => {
						db.updateTable("answers")
							.set({
								score: score,
								feedback: fullText,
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
									feedback: fullText,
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
					},
					onError: (error) => {
						notifyBugsnag(
							`get-mc-question-feedback error for ${answerId}:`,
							error,
						);
					},
				});
			} catch (error) {
				notifyBugsnag(`get-mc-question-feedback error for ${answerId}:`, error);
				throw error;
			}
		}

		feedback = streamedFeedback;
	} else if (data.questionType === "short_answer" && data.answerText) {
		try {
			const content = await operations.parse.shortAnswerFeedback(parameters);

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
