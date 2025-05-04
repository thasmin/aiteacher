import { loadSession } from "../authClient";
import db from "../db/db";
import { latitude } from "./common";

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

interface Response {
	score: number;
	lesson: string;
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
	const answerDescriptions = questions.map(answerDescription).join("\n");
	const result = await latitude.prompts.run("create-evaluation", {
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
	if (!parsed)
		throw new Error("createChapterAssessment: No response from Latitude");
	await db
		.updateTable("evaluations")
		.set({
			gradedAt: new Date(),
			score: parsed.score,
			lesson: parsed.lesson,
		})
		.where("id", "=", evalId)
		.execute();
}
