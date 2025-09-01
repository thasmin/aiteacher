import { notifyBugsnag } from "../../../postgres/utils";
import db from "../db/db";
import { publishFeedbackUpdate } from "../redis";
import { latitude } from "./common";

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
			await latitude.prompts.run("get-mc-question-feedback", {
				parameters,
				stream: true,
				onEvent: ({ event, data: eventData }) => {
					if (event === "provider-event" && eventData.type === "text-delta") {
						//@ts-expect-error types are incorrect
						streamedFeedback += eventData.textDelta;
						db.updateTable("answers")
							.set({ score: score, feedback: streamedFeedback })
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
									`get-mc-question-feedback error onEvent for ${answerId}:`,
									e,
								),
							);
					}
				},
				onFinished: (responseData) => {
					streamedFeedback = responseData.response.text;
					db.updateTable("answers")
						.set({ score: score, feedback: streamedFeedback, isComplete: true })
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
								isComplete: true,
								isCorrect: data.isCorrect,
							});
						})
						.catch((e) =>
							notifyBugsnag(
								`get-mc-question-feedback error onFinished for ${answerId}:`,
								e,
							),
						);
					feedback = responseData.response.text;
				},
				onError: (error) => {
					notifyBugsnag(
						`get-mc-question-feedback error onError for ${answerId}:`,
						error,
					);
					throw error;
				},
			});
		}

		feedback = streamedFeedback;
	} else if (data.questionType === "short_answer" && data.answerText) {
		let streamedFeedback = "";
		let parsedScore: number | null = null;
		let completeResponse = "";
		let hasError = false;

		await latitude.prompts.run("get-answer-feedback", {
			parameters,
			stream: true,
			onEvent: ({ event, data: eventData }) => {
				if (event === "provider-event" && eventData.type === "text-delta") {
					//@ts-expect-error types are incorrect
					completeResponse += eventData.textDelta;

					try {
						const parsed = JSON.parse(completeResponse);
						if (parsed.score !== undefined && parsed.feedback !== undefined) {
							parsedScore = parsed.score;
							streamedFeedback = parsed.feedback;

							db.updateTable("answers")
								.set({ score: parsedScore, feedback: streamedFeedback })
								.where("id", "=", answerId)
								.execute()
								.then(() => {
									publishFeedbackUpdate(`feedback:${data.evalId}`, {
										evalId: data.evalId,
										userId: data.userId,
										answerId: data.answerId,
										questionId: data.questionId,
										feedback: streamedFeedback,
										score: parsedScore,
										isComplete: false,
										isCorrect: data.isCorrect,
									});
								})
								.catch((e) => notifyBugsnag("get-answer-feedback error:", e));
						}
					} catch {
						// Response not complete JSON yet, continue streaming
						const feedbackMatch = completeResponse.match(
							/"feedback":\s*"([^"]*)/,
						);
						if (feedbackMatch) {
							const partialFeedback = feedbackMatch[1];
							if (partialFeedback !== streamedFeedback) {
								streamedFeedback = partialFeedback;
								db.updateTable("answers")
									.set({ feedback: streamedFeedback })
									.where("id", "=", answerId)
									.execute()
									.then(() => {
										publishFeedbackUpdate(`feedback:${data.evalId}`, {
											evalId: data.evalId,
											userId: data.userId,
											answerId: data.answerId,
											questionId: data.questionId,
											feedback: streamedFeedback,
											score: parsedScore,
											isComplete: false,
											isCorrect: data.isCorrect,
										});
									})
									.catch((e) =>
										notifyBugsnag("get-answer-feedback error 2:", e),
									);
							}
						}
					}
				}
			},
			onFinished: () => {
				try {
					const parsed = JSON.parse(completeResponse);
					if (parsed.score !== undefined && parsed.feedback !== undefined) {
						parsedScore = parsed.score;
						streamedFeedback = parsed.feedback;
					}
					db.updateTable("answers")
						.set({ isComplete: true })
						.where("id", "=", answerId)
						.execute()
						.then(() => {
							publishFeedbackUpdate(`feedback:${data.evalId}`, {
								evalId: data.evalId,
								userId: data.userId,
								answerId: data.answerId,
								questionId: data.questionId,
								feedback: streamedFeedback,
								score: parsedScore,
								isComplete: true,
								isCorrect: data.isCorrect,
							});
						})
						.catch((e) => notifyBugsnag("completing answer:", e));
				} catch (error) {
					notifyBugsnag("get-answer-feedback final parse error:", error);
					throw new Error(
						"getAnswerFeedback: Invalid response format from Latitude",
					);
				}
			},
			onError: (error) => {
				hasError = true;
				notifyBugsnag("get-answer-feedback streaming error:", error);
			},
		});

		if (!hasError && parsedScore === null)
			notifyBugsnag("get-answer-feedback: No score parsed from response");

		score = parsedScore;
		feedback = streamedFeedback;
	} else {
		throw new Error("Unable to determine question type or missing answer text");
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
