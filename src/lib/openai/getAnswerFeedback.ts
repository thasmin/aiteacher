import { notifyBugsnag } from "../../../postgres/utils";
import db from "../db/db";
import { toError } from "../errors";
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
		.leftJoin("learningObjectives as lo", "e.loId", "lo.id")
		.innerJoin("chapters as c", "e.chapterId", "c.id")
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
	const answerText =
		data.options && data.selectedOption !== null
			? `Option ${data.selectedOption + 1}: ${data.options[data.selectedOption]}`
			: "";

	const parameters = {
		titleName: data.titleName,
		chapterName: data.chapterName,
		loDetails: data.loName
			? `Your student is trying to learn the learning objective "${data.loName}". which is defined as "${data.loDescription}".`
			: "Your student is reviewing topics that they previously answered a question incorrectly on.",
		questionText: data.questionText,
		options: data.options?.join("\n") ?? "",
		answerText: data.options?.[data.selectedOption ?? 0] ?? "",
	};
	if (data.questionType !== "multiple_choice" || data.isCorrect === null) {
		notifyBugsnag(
			"getAnswerFeedback: Question must be multiple choice with isCorrect set",
		);
		throw new Error(
			"getAnswerFeedback: Question must be multiple choice with isCorrect set",
		);
	}

	score = data.isCorrect ? 100 : 0;
	let streamedFeedback = "";

	if (!data.isCorrect) {
		try {
			await operations.stream.multipleChoiceFeedback(parameters, {
				onDelta: (delta) => {
					streamedFeedback += delta;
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
				},
				onComplete: (fullText) => {
					db.updateTable("answers")
						.set({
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
			notifyBugsnag(
				`get-mc-question-feedback error for ${answerId}:`,
				toError(error),
			);
			throw error;
		}
	}

	feedback = streamedFeedback;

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
