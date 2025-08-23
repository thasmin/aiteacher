import db from "../db/db";
import { latitude } from "./common";

interface QuestionData {
	questionId: number;
	questionText: string;
	type: "multiple_choice" | "short_answer";
	answerId: number;
	answerText: string;
	score: number;
	feedback: string;
}

interface Response {
	score: number;
	lesson: string;
	knowledgeGap: string;
}

/**
 * Completes an evaluation by:
 * 1. Updating the current evaluation with final score and gradedAt
 * 2. Creating a new evaluation with updated lesson/knowledge gap for future study
 */
export default async function completeEvaluation(
	session: { userId: string },
	evalId: number,
) {
	const chapters = await db
		.selectFrom("evaluations as e")
		.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
		.innerJoin("chapters as c", "lo.chapterId", "c.id")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.select([
			"c.num as chapterNum",
			"c.name as chapterName",
			"t.id as titleId",
			"t.name as titleName",
			"lo.name as loName",
			"lo.description as loDescription",
		])
		.where("e.id", "=", evalId)
		.where("e.userId", "=", session.userId)
		.execute();
	if (chapters.length === 0)
		throw new Error("completeEvaluation: No chapter found");
	const chapter = chapters[0];

	const answerCount = await db
		.selectFrom("questions as q")
		.leftJoin("answers as a", "a.questionId", "q.id")
		.select(({ fn }) => [
			fn.count("q.id").as("qCount"),
			fn.count("a.id").as("aCount"),
		])
		.where("q.evalId", "=", evalId)
		.executeTakeFirst();
	if (answerCount && answerCount.qCount !== answerCount.aCount)
		throw new Error("completeEvaluation: At least one question not answered");

	const questions = await db
		.selectFrom("questions as q")
		.innerJoin("answers as a", "q.id", "a.questionId")
		.select([
			"q.id as questionId",
			"q.text as questionText",
			"q.type",
			"a.id as answerId",
			"a.answerText",
			"a.score",
			"a.feedback",
		])
		.where("q.evalId", "=", evalId)
		.orderBy("q.id")
		.execute();

	const answerDescription = (qd: QuestionData) => {
		const output: string[] = [
			`The student was asked a ${qd.type.replace("_", " ")} question "${qd.questionText}" and`,
		];
		if (qd.type === "multiple_choice")
			output.push(
				qd.score === 100 ? "answered correctly" : "answered incorrectly",
			);
		else if (qd.type === "short_answer")
			output.push(
				`gave the answer "${qd.answerText}", received a score of ${qd.score}, and got the feedback "${qd.feedback}"`,
			);
		else throw new Error("completeEvaluation: Unknown question type");
		return output.join(" ");
	};
	const answerDescriptions = questions.map(answerDescription).join("\n");
	const result = await latitude.prompts.run("create-evaluation", {
		versionUuid: "a711484b-a5fb-452b-82f1-07d45c4e6069",
		parameters: {
			titleName: chapter.titleName,
			chapterName: chapter.chapterName,
			loName: chapter.loName,
			loDescription: chapter.loDescription,
			answerDescriptions: answerDescriptions,
		},
	});
	const parsed =
		result?.response.streamType === "object"
			? (result.response.object as Response)
			: null;
	if (!parsed) throw new Error("completeEvaluation: No response from Latitude");
	// Get the loId for creating the new evaluation
	const currentEval = await db
		.selectFrom("evaluations")
		.select(["loId"])
		.where("id", "=", evalId)
		.executeTakeFirstOrThrow();

	return db.transaction().execute(async (trx) => {
		// Step 1: Complete the current evaluation (preserve original lesson/knowledge gap)
		await trx
			.updateTable("evaluations")
			.set({
				gradedAt: new Date(),
				score: parsed.score,
				// Keep original lesson/knowledgeGap that student actually studied
			})
			.where("id", "=", evalId)
			.execute();

		// Step 2: Create new evaluation with updated lesson/knowledge gap for future study
		const newEvalId = await trx
			.insertInto("evaluations")
			.values({
				loId: currentEval.loId,
				userId: session.userId,
				lesson: parsed.lesson, // Updated lesson based on performance
				knowledgeGap: parsed.knowledgeGap, // Refined knowledge gap
				// gradedAt remains null (draft state for future study)
			})
			.returning("id")
			.execute()
			.then((r) => r[0].id);
		return newEvalId;
	});
}
