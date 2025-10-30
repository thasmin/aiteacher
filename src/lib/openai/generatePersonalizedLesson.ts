import db from "../db/db";
import operations from "./operations";

/**
 * Generates a personalized lesson for future study based on evaluation performance.
 * Creates or updates a new evaluation with an updated lesson and knowledge gap.
 * Note: Knowledge gap generation is now handled at completion time (not creation time).
 */
export default async function generatePersonalizedLesson(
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
		throw new Error("generatePersonalizedLesson: No chapter found");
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
		throw new Error(
			"generatePersonalizedLesson: At least one question not answered",
		);

	const questions = await db
		.selectFrom("questions as q")
		.innerJoin("answers as a", "q.id", "a.questionId")
		.select([
			"q.id as questionId",
			"q.text as questionText",
			"q.type",
			"a.id as answerId",
			"a.answerText",
			"a.isCorrect",
			"a.feedback",
		])
		.where("q.evalId", "=", evalId)
		.orderBy("q.id")
		.execute();

	const answerDescription = (qd: (typeof questions)[0]) => {
		const output: string[] = [
			`The student was asked a ${qd.type.replace("_", " ")} question "${qd.questionText}" and`,
		];
		if (qd.type === "multiple_choice")
			output.push(qd.isCorrect ? "answered correctly" : "answered incorrectly");
		else if (qd.type === "short_answer") {
			const feedbackPart = qd.feedback ? ` and got the feedback "${qd.feedback}"` : "";
			output.push(`gave the answer "${qd.answerText}"${feedbackPart}`);
		} else throw new Error("generatePersonalizedLesson: Unknown question type");
		return output.join(" ");
	};
	const answerDescriptions = questions.map(answerDescription).join("\n");

	const parsed = await operations.parse.personalizedLesson({
		titleName: chapter.titleName,
		chapterName: chapter.chapterName,
		loName: chapter.loName,
		loDescription: chapter.loDescription,
		answerDescriptions,
	});

	// Get the loId and chapterId for creating the new evaluation
	const currentEval = await db
		.selectFrom("evaluations")
		.select(["loId", "chapterId"])
		.where("id", "=", evalId)
		.executeTakeFirstOrThrow();

	let newEvalId = await db
		.selectFrom("evaluations")
		.where("loId", "=", currentEval.loId)
		.where("userId", "=", session.userId)
		.where("completedAt", "is", null)
		.where("id", ">", evalId)
		.select("id")
		.executeTakeFirst()
		.then((r) => r?.id);

	// Create/update evaluation with personalized lesson for future study
	return db.transaction().execute(async (trx) => {
		if (newEvalId) {
			await trx
				.updateTable("evaluations")
				.set({
					lesson: parsed.lesson,
					knowledgeGap: parsed.knowledgeGap,
				})
				.where("id", "=", newEvalId)
				.execute();
		} else {
			newEvalId = await trx
				.insertInto("evaluations")
				.values({
					loId: currentEval.loId,
					chapterId: currentEval.chapterId,
					userId: session.userId,
					lesson: parsed.lesson, // Updated lesson based on performance
					knowledgeGap: parsed.knowledgeGap, // Refined knowledge gap
					// completedAt remains null (draft state for future study)
				})
				.returning("id")
				.execute()
				.then((r) => r[0].id);
		}

		return newEvalId;
	});
}
