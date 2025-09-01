import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { notifyBugsnag } from "../../../postgres/utils";
import db from "../db/db";
import { openai } from "./common";

interface QuestionData {
	questionId: number;
	questionText: string;
	type: "multiple_choice" | "short_answer";
	answerId: number;
	answerText: string;
	score: number;
	feedback: string;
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
	const result = await openai.responses.parse({
		model: "gpt-5-mini",
		input: `
A student is preparing for a certification test on ${chapter.titleName}.
They are studying a chapter titled ${chapter.chapterName}.
Your student is trying to learn the learning objective "${chapter.loName}"
which is defined as "${chapter.loDescription}".
They were asked some questions to test their knowledge of the learning objective.
${answerDescriptions}
Please give an score from 60 to 100 that represents their knowledge of the learning objective.
To create this score, each correct multiple choice question is scored as 100 and each incorrect multiple choice question is scored as 60.
Combine the scores of each multiple choice question and short answer question to create the final score.
Short answer questions should count five times towards the final score.
Please create a lesson with the information necessary to master the learning objective. The lesson should be directed towards the student. Do not include next steps in the lesson.
The student can only read markdown-formatted text. 
Please start the lesson by identifying what the student got wrong 
and proceed with the information necessary for the student to get the next question right.
The lesson should be direct and concise.
		`,
		text: {
			format: zodTextFormat(
				z.object({
					score: z.number().min(0).max(100),
					knowledgeGap: z.string(),
					lesson: z.string(),
				}),
				"evaluation",
			),
		},
	});

	const content = result.output_parsed;
	if (!content) {
		notifyBugsnag("createEvaluation: No response from OpenAI");
		throw new Error("createEvaluation: No response from OpenAI");
	}

	if (content.score === undefined || !content.lesson) {
		notifyBugsnag("createEvaluation: Missing fields in response");
		throw new Error("createEvaluation: Missing score or lesson in response");
	}
	await db
		.updateTable("evaluations")
		.set({
			gradedAt: new Date(),
			score: content.score,
			knowledgeGap: content.knowledgeGap,
			lesson: content.lesson,
		})
		.where("id", "=", evalId)
		.executeTakeFirstOrThrow();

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
				score: content.score,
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
				lesson: content.lesson, // Updated lesson based on performance
				knowledgeGap: content.knowledgeGap, // Refined knowledge gap
				// gradedAt remains null (draft state for future study)
			})
			.returning("id")
			.execute()
			.then((r) => r[0].id);
		return newEvalId;
	});
}
