import { json } from "@tanstack/react-start";
import { getSession } from "../auth";
import db from "../db/db";
import createEvaluation from "../openai/createEvaluation";
import getAnswerFeedback from "../openai/getAnswerFeedback";

export interface AnswerQuestion {
	questionId: number;
	answer: string;
}

export async function answerQuestions(answers: AnswerQuestion[]) {
	const session = await getSession();
	if (!session) throw json({ error: "No session found" }, { status: 401 });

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
		throw json(
			{ error: "All questions must be part of the same evaluation" },
			{ status: 400 },
		);

	const evalId = evalIds[0].evalId;
	const answerIds = await Promise.all(
		answers.map(async (answer) => {
			const question = await db
				.selectFrom("questions")
				.select(["type", "correctOption"])
				.where("id", "=", answer.questionId)
				.executeTakeFirstOrThrow();

			let isCorrect: boolean | null = null;
			if (question.type === "multiple_choice" && answer.answer !== undefined)
				isCorrect = +answer.answer === question.correctOption;

			await db
				.deleteFrom("answers")
				.where("questionId", "=", answer.questionId)
				.execute();
			return db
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
	return { success: true };
}
