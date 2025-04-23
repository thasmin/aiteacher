import { sql } from "kysely";
import { z } from "zod";
import { getSession } from "../auth";
import db from "../db/db";
import { callOpenAI } from "./common";

export interface Question {
	id: number;
	text: string;
	type: "short_answer" | "multiple_choice";
	options: string[] | null;
	correctOption: number | null;
}

const MultipleChoiceQuestionEvent = z.object({
	question: z.object({
		text: z.string(),
		type: z.literal("multiple_choice"),
		options: z.array(z.string()),
		correctOption: z.number(),
	}),
});

const ShortAnswerQuestionEvent = z.object({
	question: z.object({
		text: z.string(),
		type: z.literal("short_answer"),
	}),
});

export default async function getQuestions(loId: number): Promise<Question[]> {
	const session = await getSession();
	if (!session) throw new Error("error getting questions: no session found");

	const dbQuestions = await db
		.selectFrom("questions as q")
		.leftJoin("answers as a", "q.id", "a.questionId")
		.innerJoin("evaluations as e", "q.evalId", "e.id")
		.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
		.where("lo.id", "=", loId)
		.select([
			"e.id as evalId",
			"q.id as questionId",
			"q.text as questionText",
			"q.type as questionType",
			"q.options",
			"q.correctOption",
			"a.score",
			"a.feedback",
		])
		.execute();

	const data = dbQuestions[0];
	// The student needs to answer the question before getting a new one
	if (data?.questionId && !data.score) {
		return dbQuestions
			.filter((q) => q.score === null)
			.map((q) => ({
				id: q.questionId,
				text: q.questionText,
				type: q.questionType,
				options:
					q.questionType === "multiple_choice" ? (q.options as string[]) : null,
				correctOption:
					q.questionType === "multiple_choice" ? q.correctOption : null,
			}));
	}

	const lo = await db
		.selectFrom("learningObjectives as lo")
		.select(["lo.id", "lo.name", "lo.description"])
		.where("lo.id", "=", loId)
		.executeTakeFirst();

	if (!lo) throw new Error("Learning objective not found");

	let evaluation = await db
		.selectFrom("evaluations")
		.select("id")
		.where("loId", "=", loId)
		.where("userId", "=", session.userId)
		.executeTakeFirst();
	if (!evaluation) {
		evaluation = await db
			.insertInto("evaluations")
			.values({ loId, userId: session.userId })
			.returning("id")
			.executeTakeFirstOrThrow();
	}

	const evalId = evaluation.id;
	return generateQuestions(evalId, {
		feedback: data?.feedback,
		score: data?.score,
	});
}

export async function generateQuestions(
	evalId: number,
	data: {
		score: number | null;
		feedback: string | null;
	},
): Promise<Question[]> {
	const session = await getSession();
	if (!session) throw new Error("Cannot get answer feedback: No session found");

	const { titleName, loName, loDescription } = await db
		.selectFrom("evaluations as e")
		.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
		.innerJoin("chapters as c", "lo.chapterId", "c.id")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.where("e.id", "=", evalId)
		.select([
			"t.name as titleName",
			"lo.name as loName",
			"lo.description as loDescription",
		])
		.executeTakeFirstOrThrow();

	const scoreMessage =
		data.score && data.feedback
			? `The student's last answer to a question for this learning objective received a score of ${data.score} and feedback of "${data.feedback}".`
			: "You don't know how much the student knows about this learning objective.";

	const content = [
		`You're teaching a student who is trying to pass an exam on ${titleName}\n`,
		`Your student is trying to learn the learning objective "${loName}"`,
		`which is defined as "${loDescription}".`,
		scoreMessage,
		"Please create enough multiple choice questions for this student to test their knowledge of the learning objective.",
		"The multiple choice questions should have 3-4 options where only one is correct.",
		"The multiple choice questions should be challenging to an expert in the subject.",
		"Incorrect options should be similar to the correct option except for a small detail that makes it clearly incorrect.",
		"In addition, please create one short answer question that covers the main points of the learning objective.",
	].join("\n");

	const responseType = z.object({
		short_answer: ShortAnswerQuestionEvent,
		multiple_choice: z.array(MultipleChoiceQuestionEvent),
	});

	const parsed = await callOpenAI(content, responseType, {
		userId: session.userId,
		queryKey: ["generateQuestions", evalId],
	});

	const results = [
		...parsed.multiple_choice.map((q) => q.question),
		parsed.short_answer.question,
	];

	const newQuestions: Question[] = [];

	for (const question of results) {
		const result = await db
			.insertInto("questions")
			.values({
				evalId,
				text: question.text,
				type: question.type,
				options:
					question.type === "multiple_choice"
						? sql`(${JSON.stringify(question.options)})::jsonb`
						: null,
				correctOption:
					question.type === "multiple_choice" ? question.correctOption : null,
			})
			.returning("id")
			.executeTakeFirstOrThrow();

		newQuestions.push({
			id: result.id,
			text: question.text,
			type: question.type,
			options: question.type === "multiple_choice" ? question.options : null,
			correctOption:
				question.type === "multiple_choice" ? question.correctOption : null,
		});
	}

	return newQuestions;
}
