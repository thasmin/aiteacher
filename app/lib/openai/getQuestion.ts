import { sql } from "kysely";
import { getSession } from "../auth";
import db from "../db/db";
import { latitude } from "./common";

export interface Question {
	id: number;
	text: string;
	type: "short_answer" | "multiple_choice";
	options: string[] | null;
	correctOption: number | null;
}

interface LLMResponse {
	lesson: string;
	shortAnswerQuestion: {
		text: string;
	};
	multipleChoiceQuestions: {
		text: string;
		options: string[];
		correctOption: number;
	}[];
}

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
	if (data?.questionId && data.score === null) {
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

	return generateQuestions(loId);
}

export async function generateQuestions(loId: number): Promise<Question[]> {
	const session = await getSession();
	if (!session) throw new Error("Cannot get answer feedback: No session found");

	const { titleName, chapterName, loName, loDescription } = await db
		.selectFrom("learningObjectives as lo")
		.innerJoin("chapters as c", "lo.chapterId", "c.id")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.where("lo.id", "=", loId)
		.select([
			"t.name as titleName",
			"c.name as chapterName",
			"lo.name as loName",
			"lo.description as loDescription",
		])
		.executeTakeFirstOrThrow();

	const latestEval = await db
		.selectFrom("latestEvaluations")
		.select(["id", "score"])
		.where("loId", "=", loId)
		.where("userId", "=", session.userId)
		.executeTakeFirst();
	if (latestEval && !latestEval.score) {
		const existingQuestions = await db
			.selectFrom("questions")
			.where("evalId", "=", latestEval.id)
			.orderBy("type", "asc")
			.selectAll()
			.execute();
		if (existingQuestions.length > 0) return existingQuestions;
	}
	let scoreMessage = "";
	if (latestEval) {
		const questions = await db
			.selectFrom("questions as q")
			.leftJoin("answers as a", "q.id", "a.questionId")
			.where("evalId", "=", latestEval.id)
			.orderBy("type", "asc")
			.select([
				"q.text",
				"q.type",
				"q.options",
				"q.correctOption",
				"a.answerText",
			])
			.execute();
		scoreMessage = [
			"The student previously answered questions for this learning objective.",
			...questions.map((q) => {
				if (q.type === "multiple_choice")
					return `Question: ${q.text}\nAnswer: ${q.answerText}\nOptions: ${q.options?.join(", ")}\nCorrect answer: ${q.options?.[q.correctOption ?? 0]}`;

				return `Question: ${q.text}\nAnswer: ${q.answerText}`;
			}),
		].join("\n");
	} else {
		const assessment = await db
			.selectFrom("chapterAssessments as ca")
			.innerJoin("chapters as c", "ca.chapterId", "c.id")
			.innerJoin("learningObjectives as lo", "ca.chapterId", "lo.chapterId")
			.where("ca.userId", "=", session.userId)
			.where("lo.id", "=", loId)
			.select(["c.question", "ca.answer"])
			.executeTakeFirstOrThrow();
		scoreMessage = [
			"The student previously answered a question for the chapter that contains this learning objective.",
			`Question: ${assessment.question}`,
			`Answer: ${assessment.answer}`,
		].join("\n");
	}

	const result = await latitude.prompts.run("get-questions", {
		parameters: { titleName, chapterName, loName, loDescription, scoreMessage },
	});
	const parsed =
		result?.response.streamType === "object"
			? (result.response.object as LLMResponse)
			: null;
	if (!parsed) throw new Error("getQuestions: No response from Latitude");

	const evalId = await db.transaction().execute(async (trx) => {
		const { id: evalId } = await trx
			.insertInto("evaluations")
			.values({ loId, userId: session.userId, lesson: parsed.lesson })
			.returning("id")
			.executeTakeFirstOrThrow();
		for (const question of parsed.multipleChoiceQuestions) {
			await trx
				.insertInto("questions")
				.values({
					evalId,
					text: question.text,
					type: "multiple_choice",
					options: sql`(${JSON.stringify(question.options)})::jsonb`,
					correctOption: question.correctOption,
				})
				.returning("id")
				.executeTakeFirstOrThrow();
		}
		// testing not using the short answer question
		/*
		await trx
			.insertInto("questions")
			.values({
				evalId,
				text: parsed.shortAnswerQuestion.text,
				type: "short_answer",
			})
			.returning("id")
			.executeTakeFirstOrThrow();
		*/
		return evalId;
	});

	return db
		.selectFrom("questions")
		.where("evalId", "=", evalId)
		.orderBy("type", "asc")
		.selectAll()
		.execute();
}
