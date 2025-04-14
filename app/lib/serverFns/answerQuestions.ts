import { createServerFn } from "@tanstack/react-start";
import { sql } from "bun";
import { getCookie } from "vinxi/http";
import { z } from "zod";
import createEvaluation from "../openai/createEvaluation";
import getAnswerFeedback from "../openai/getAnswerFeedback";
import { getSession } from "../utils";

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
		const session = await getSession(getCookie("aitSession"));
		if (!session) throw new Error("No session found");

		const evalIds =
			await sql`SELECT DISTINCT eval_id FROM questions WHERE id IN ${sql(answers.map((a) => a.questionId))}`;
		if (evalIds.length !== 1)
			throw new Error("All questions must be part of the same evaluation");
		const evalId = evalIds[0].eval_id;

		const answerIds = await Promise.all(
			answers.map(async (answer) => {
				const questionData: QuestionData[] =
					await sql`SELECT type, correct_option FROM questions WHERE id = ${answer.questionId}`;
				const question = questionData[0];
				if (!question)
					throw new Error(`Question ${answer.questionId} not found`);

				let isCorrect: boolean | null = null;
				if (
					question.type === "multiple_choice" &&
					answer.answer !== undefined
				) {
					isCorrect = +answer.answer === questionData[0].correct_option;
				}

				await sql`DELETE FROM answers WHERE question_id = ${answer.questionId}`;
				const result: { id: number }[] = await sql`
				INSERT INTO answers(question_id, user_id, answer_text, selected_option, is_correct)
				VALUES(
					${answer.questionId}, 
					${session.userId}, 
					${question.type === "short_answer" ? answer.answer : null}, 
					${question.type === "multiple_choice" ? +answer.answer : null}, 
					${isCorrect}
				)
				RETURNING id
			`;
				return result[0].id;
			}),
		);
		await Promise.all(answerIds.map(getAnswerFeedback));
		await createEvaluation(evalId);
	});

export default answerQuestions;
