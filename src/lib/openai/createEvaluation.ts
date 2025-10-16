import { sql } from "kysely";
import { trackAnalytics } from "../analytics";
import db from "../db/db";
import operations from "./operations";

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
			"a.isCorrect",
			"a.score",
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
			let scoreFeedback = "";
			if (qd.score && qd.feedback)
				scoreFeedback = `, received a score of ${qd.score}, and got the feedback "${qd.feedback}"`;
			output.push(`gave the answer "${qd.answerText}"${scoreFeedback}`);
		} else throw new Error("completeEvaluation: Unknown question type");
		return output.join(" ");
	};
	const answerDescriptions = questions.map(answerDescription).join("\n");

	const parsed = await operations.parse.evaluation({
		titleName: chapter.titleName,
		chapterName: chapter.chapterName,
		loName: chapter.loName,
		loDescription: chapter.loDescription,
		answerDescriptions,
	});

	// Get the loId for creating the new evaluation
	const currentEval = await db
		.selectFrom("evaluations")
		.select(["loId"])
		.where("id", "=", evalId)
		.executeTakeFirstOrThrow();

	let newEvalId = await db
		.selectFrom("evaluations")
		.where("loId", "=", currentEval.loId)
		.where("userId", "=", session.userId)
		.where("gradedAt", "is", null)
		.where("id", ">", evalId)
		.select("id")
		.executeTakeFirst()
		.then((r) => r?.id);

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
					userId: session.userId,
					lesson: parsed.lesson, // Updated lesson based on performance
					knowledgeGap: parsed.knowledgeGap, // Refined knowledge gap
					// gradedAt remains null (draft state for future study)
				})
				.returning("id")
				.execute()
				.then((r) => r[0].id);
		}

		// Check if chapter is fully completed
		const chapterInfo = await trx
			.selectFrom("evaluations as e")
			.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
			.innerJoin("chapters as c", "lo.chapterId", "c.id")
			.select(["c.id as chapterId", "c.titleId"])
			.where("e.id", "=", evalId)
			.executeTakeFirstOrThrow();

		const loStats = await trx
			.selectFrom("learningObjectives as lo")
			.leftJoin("latestEvaluations as e", (join) =>
				join.onRef("e.loId", "=", "lo.id").on("e.userId", "=", session.userId),
			)
			.select(({ fn }) => [
				fn.count("lo.id").as("totalLos"),
				fn
					.count("e.id")
					.filterWhere("e.gradedAt", "is not", null)
					.as("completedLos"),
			])
			.where("lo.chapterId", "=", chapterInfo.chapterId)
			.where("lo.deleted", "=", false)
			.executeTakeFirst();

		const isChapterCompleted =
			loStats &&
			Number(loStats.totalLos) > 0 &&
			Number(loStats.completedLos) === Number(loStats.totalLos);

		if (isChapterCompleted) {
			// Check if chapter_completed event was already tracked for this chapter
			const existingChapterEvent = await trx
				.selectFrom("analyticsEvents")
				.select("id")
				.where("userId", "=", session.userId)
				.where("eventType", "=", "chapter_completed")
				.where(
					sql<boolean>`metadata @> ${JSON.stringify({ chapterId: chapterInfo.chapterId })}::jsonb`,
				)
				.executeTakeFirst();

			if (!existingChapterEvent) {
				await trackAnalytics("chapter_completed", session.userId, {
					chapterId: chapterInfo.chapterId,
					titleId: chapterInfo.titleId,
					score: parsed.score,
				});
			}

			// Check if title is completed
			const titleStats = await trx
				.selectFrom("chapters as c")
				.leftJoin("learningObjectives as lo", "c.id", "lo.chapterId")
				.leftJoin("latestEvaluations as e", (join) =>
					join
						.onRef("e.loId", "=", "lo.id")
						.on("e.userId", "=", session.userId),
				)
				.select(({ fn }) => [
					fn.countAll().as("totalChapters"),
					fn
						.count("e.id")
						.filterWhere("e.gradedAt", "is not", null)
						.as("completedChapters"),
				])
				.where("c.titleId", "=", chapterInfo.titleId)
				.where("lo.deleted", "=", false)
				.groupBy("c.id")
				.having(({ fn, eb }) =>
					eb(
						fn.count("lo.id"),
						"=",
						fn.count("e.id").filterWhere("e.gradedAt", "is not", null),
					),
				)
				.execute();

			const totalChapters = await trx
				.selectFrom("chapters")
				.select(({ fn }) => fn.countAll().as("count"))
				.where("titleId", "=", chapterInfo.titleId)
				.executeTakeFirstOrThrow();

			const isTitleCompleted =
				Number(totalChapters.count) > 0 &&
				titleStats.length === Number(totalChapters.count);

			if (isTitleCompleted) {
				// Check if title_completed event was already tracked for this title
				const existingTitleEvent = await trx
					.selectFrom("analyticsEvents")
					.select("id")
					.where("userId", "=", session.userId)
					.where("eventType", "=", "title_completed")
					.where(
						sql<boolean>`metadata @> ${JSON.stringify({ titleId: chapterInfo.titleId })}::jsonb`,
					)
					.executeTakeFirst();

				if (!existingTitleEvent) {
					await trackAnalytics("title_completed", session.userId, {
						titleId: chapterInfo.titleId,
						score: parsed.score,
					});
				}
			}
		}

		await trackAnalytics("lesson_completed", session.userId, {
			evalId,
			loId: currentEval.loId,
			chapterId: chapterInfo.chapterId,
			titleId: chapterInfo.titleId,
			score: parsed.score,
		});

		return newEvalId;
	});
}
