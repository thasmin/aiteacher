import { z } from "zod";
import { loadSession } from "../authClient";
import db from "../db/db";
import { callOpenAI } from "./common";

export default async function createEvaluationWithSession(evalId: number) {
	const session = await loadSession();
	if (!session) throw new Error("createEvaluation: No session found");
	return createEvaluation({ userId: session.userId }, evalId);
}

interface QuestionData {
	questionId: number;
	questionText: string;
	type: "multiple_choice" | "short_answer";
	answerId: number;
	answerText: string;
	score: number;
	feedback: string;
}

export async function createEvaluation(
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
		throw new Error("createEvaluation: No chapter found");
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
		throw new Error("createEvaluation: At least one question not answered");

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
		else throw new Error("createEvaluation: Unknown question type");
		return output.join(" ");
	};
	const answerDescriptions = questions.map(answerDescription);

	const content = [
		`You're teaching chapter ${chapter.chapterNum} of ${chapter.titleName}.\n`,
		`Your student is trying to learn the learning objective "${chapter.loName}"`,
		`which is defined as "${chapter.loDescription}".\n`,
		"They were asked some questions to test their knowledge of the learning objective.",
		...answerDescriptions,
		"Please give an score from 60 to 100 that represents their knowledge of the learning objective.",
		"To create this score, each correct multiple choice question is scored as 100 and each incorrect multiple choice question is scored as 60.",
		"Combine the scores of each multiple choice question and short answer question to create the final score.",
		"Short answer questions should count five times towards the final score.",
		"Please create a lesson with the information necessary to master the learning objective.",
		"The student can only read markdown-formatted text. Do not include next steps in the lesson.",
		"Please start the lesson by identifying what the student got wrong ",
		"and proceed with the information necessary for the student to get the next question right.",
		"Assume the student has read the chapter and knows the content.",
	].join(" ");
	const responseType = z.object({
		score: z.number(),
		lessonMarkdown: z.string(),
	});
	const parsed = await callOpenAI(content, responseType, {
		userId: session.userId,
		queryKey: ["createEvaluation", evalId],
	});
	await db
		.updateTable("evaluations")
		.set({
			gradedAt: new Date(),
			score: parsed.score,
			lesson: parsed.lessonMarkdown,
		})
		.where("id", "=", evalId)
		.execute();
}
