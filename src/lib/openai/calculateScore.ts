import { sql } from "kysely";
import { trackAnalytics } from "../analytics";
import db from "../db/db";
import operations from "./operations";

/**
 * Quickly calculates and sets the score for an evaluation.
 * This is the fast path - just score calculation and knowledge gap.
 * The personalized lesson generation happens separately in the background.
 */
export default async function calculateScore(
	session: { userId: string },
	evalId: number,
) {
	// Get evaluation context
	const chapters = await db
		.selectFrom("evaluations as e")
		.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
		.innerJoin("chapters as c", "lo.chapterId", "c.id")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.select([
			"c.num as chapterNum",
			"c.name as chapterName",
			"c.id as chapterId",
			"t.id as titleId",
			"t.name as titleName",
			"lo.id as loId",
			"lo.name as loName",
			"lo.description as loDescription",
		])
		.where("e.id", "=", evalId)
		.where("e.userId", "=", session.userId)
		.execute();

	if (chapters.length === 0)
		throw new Error("calculateScore: No chapter found");

	const chapter = chapters[0];

	// Verify all questions are answered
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
		throw new Error("calculateScore: At least one question not answered");

	// Get questions and answers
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

	// Format answer descriptions for LLM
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
		} else throw new Error("calculateScore: Unknown question type");
		return output.join(" ");
	};
	const answerDescriptions = questions.map(answerDescription).join("\n");

	// Calculate score using LLM
	const parsed = await operations.parse.scoreCalculation({
		titleName: chapter.titleName,
		chapterName: chapter.chapterName,
		loName: chapter.loName,
		loDescription: chapter.loDescription,
		answerDescriptions,
	});

	// Update evaluation with score only (preserving historical lesson and knowledgeGap)
	return db.transaction().execute(async (trx) => {
		await trx
			.updateTable("evaluations")
			.set({
				score: parsed.score,
				gradedAt: new Date(),
			})
			.where("id", "=", evalId)
			.execute();

		// Check if chapter is fully completed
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
			.where("lo.chapterId", "=", chapter.chapterId)
			.where("lo.deleted", "=", false)
			.executeTakeFirst();

		const isChapterCompleted =
			loStats &&
			Number(loStats.totalLos) > 0 &&
			Number(loStats.completedLos) === Number(loStats.totalLos);

		if (isChapterCompleted) {
			// Check if chapter_completed event was already tracked
			const existingChapterEvent = await trx
				.selectFrom("analyticsEvents")
				.select("id")
				.where("userId", "=", session.userId)
				.where("eventType", "=", "chapter_completed")
				.where(
					sql<boolean>`metadata @> ${JSON.stringify({ chapterId: chapter.chapterId })}::jsonb`,
				)
				.executeTakeFirst();

			if (!existingChapterEvent) {
				await trackAnalytics("chapter_completed", session.userId, {
					chapterId: chapter.chapterId,
					titleId: chapter.titleId,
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
				.where("c.titleId", "=", chapter.titleId)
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
				.where("titleId", "=", chapter.titleId)
				.executeTakeFirstOrThrow();

			const isTitleCompleted =
				Number(totalChapters.count) > 0 &&
				titleStats.length === Number(totalChapters.count);

			if (isTitleCompleted) {
				// Check if title_completed event was already tracked
				const existingTitleEvent = await trx
					.selectFrom("analyticsEvents")
					.select("id")
					.where("userId", "=", session.userId)
					.where("eventType", "=", "title_completed")
					.where(
						sql<boolean>`metadata @> ${JSON.stringify({ titleId: chapter.titleId })}::jsonb`,
					)
					.executeTakeFirst();

				if (!existingTitleEvent) {
					await trackAnalytics("title_completed", session.userId, {
						titleId: chapter.titleId,
						score: parsed.score,
					});
				}
			}
		}

		// Track lesson completion
		await trackAnalytics("lesson_completed", session.userId, {
			evalId,
			loId: chapter.loId,
			chapterId: chapter.chapterId,
			titleId: chapter.titleId,
			score: parsed.score,
		});
	});
}
