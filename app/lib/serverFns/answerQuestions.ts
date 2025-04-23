import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSession } from "../auth";
import db from "../db/db";
import createEvaluation from "../openai/createEvaluation";
import getAnswerFeedback from "../openai/getAnswerFeedback";

interface QuestionData {
	type: "multiple_choice" | "short_answer";
	correct_option?: number;
}

// TODO: validate that mutiple questions have numeric answers
const answerQuestionArgs = z.array(
	z.object({
		questionId: z.number(),
		answer: z.string().nonempty(),
	}),
);
export const answerQuestions = createServerFn({ method: "POST" })
	.validator(answerQuestionArgs)
	.handler(async ({ data: answers }) => {
		const session = await getSession();
		if (!session) throw new Error("No session found");

		const evalIds = await db
			.selectFrom("questions as q")
			.select("q.evalId")
			.distinct()
			.where(
				"q.id",
				"in",
				answers.map((a) => a.questionId),
			)
			.execute();
		if (evalIds.length !== 1)
			throw new Error("All questions must be part of the same evaluation");
		const evalId = evalIds[0].evalId;

		const answerIds = await Promise.all(
			answers.map(async (answer) => {
				const questionData = await db
					.selectFrom("questions")
					.select(["type", "correctOption"])
					.where("id", "=", answer.questionId)
					.execute();
				const question = questionData[0];
				if (!question)
					throw new Error(`Question ${answer.questionId} not found`);

				let isCorrect: boolean | null = null;
				if (
					question.type === "multiple_choice" &&
					answer.answer !== undefined
				) {
					isCorrect = +answer.answer === questionData[0].correctOption;
				}

				await db
					.deleteFrom("answers")
					.where("questionId", "=", answer.questionId)
					.execute();
				return await db
					.insertInto("answers")
					.values({
						questionId: answer.questionId,
						userId: session.userId,
						answerText: question.type === "short_answer" ? answer.answer : null,
						selectedOption:
							question.type === "multiple_choice" ? +answer.answer : null,
						isCorrect,
					})
					.returning("id")
					.executeTakeFirstOrThrow()
					.then((r) => r.id);
			}),
		);
		await Promise.all(answerIds.map(getAnswerFeedback));
		await createEvaluation(evalId);
	});

export default answerQuestions;
