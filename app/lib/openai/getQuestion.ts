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

	const { titleName, chapterName, loName, loDescription } = await db
		.selectFrom("evaluations as e")
		.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
		.innerJoin("chapters as c", "lo.chapterId", "c.id")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.where("e.id", "=", evalId)
		.select([
			"t.name as titleName",
			"c.name as chapterName",
			"lo.name as loName",
			"lo.description as loDescription",
		])
		.executeTakeFirstOrThrow();

	const scoreMessage =
		data.score && data.feedback
			? `The student's last answer to a question for this learning objective received a score of ${data.score} and feedback of "${data.feedback}".`
			: "You don't know how much the student knows about this learning objective.";
	const result = await latitude.prompts.run("get-questions", {
		versionUuid: "54f7106c-dd5d-444a-baf4-71a2984c79ef",
		parameters: { titleName, chapterName, loName, loDescription, scoreMessage },
	});
	const parsed =
		result?.response.streamType === "object"
			? (result.response.object as LLMResponse)
			: null;
	if (!parsed) throw new Error("getAnswerFeedback: No response from Latitude");

	await db
		.insertInto("questions")
		.values({
			evalId,
			text: parsed.shortAnswerQuestion.text,
			type: "short_answer",
		})
		.returning("id")
		.executeTakeFirstOrThrow();
	for (const question of parsed.multipleChoiceQuestions) {
		await db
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

	return db
		.selectFrom("questions")
		.where("evalId", "=", evalId)
		.orderBy("type", "asc")
		.selectAll()
		.execute();
}
