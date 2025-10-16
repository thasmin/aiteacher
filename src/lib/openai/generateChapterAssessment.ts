import { logError } from "../../../postgres/utils";
import { queueLessonsJob } from "../../workers/pgBoss";
import { trackAnalytics } from "../analytics";
import db from "../db/db";
import { publishChapterCompletionUpdate } from "../redis";
import operations from "./operations";

export default async function createChapterAssessment(
	session: { userId: string },
	chapterId: number,
	answer: string,
) {
	try {
		const chapters = await db
			.selectFrom("chapters as c")
			.innerJoin("titles as t", "c.titleId", "t.id")
			.select([
				"c.num as chapterNum",
				"c.name as chapterName",
				"c.question",
				"c.titleId",
				"t.name as titleName",
			])
			.where("c.id", "=", chapterId)
			.execute();
		if (chapters.length === 0)
			throw new Error("createChapterAssessment: No chapter found");
		const chapter = chapters[0];
		const learningObjectives = await db
			.selectFrom("learningObjectives")
			.select(["id", "num", "name", "description"])
			.where("chapterId", "=", chapterId)
			.where("deleted", "=", false)
			.orderBy("num")
			.execute();
		const loDescriptions = learningObjectives
			.map(
				(lo) =>
					`Learning objective ${lo.num + 1} is called "${lo.name}" and can be described by "${lo.description}"`,
			)
			.join("\n");
		const params = {
			titleName: chapter.titleName,
			chapterName: chapter.chapterName,
			question: chapter.question,
			answer,
			loDescriptions,
		};

		const assessmentId = await db.transaction().execute(async (trx) => {
			await trx
				.deleteFrom("chapterAssessments")
				.where("chapterId", "=", chapterId)
				.where("userId", "=", session.userId)
				.execute();
			const newId = await trx
				.insertInto("chapterAssessments")
				.values({
					chapterId,
					userId: session.userId,
					answer,
					score: null,
					knowledgeGap: null,
				})
				.returning("id")
				.executeTakeFirstOrThrow()
				.then((r) => r.id);
			return newId;
		});

		// Check if this is the first time user has started this title
		const previousTitleActivity = await db
			.selectFrom("chapterAssessments as ca")
			.innerJoin("chapters as c", "ca.chapterId", "c.id")
			.select("ca.id")
			.where("c.titleId", "=", chapter.titleId)
			.where("ca.userId", "=", session.userId)
			.where("ca.id", "!=", assessmentId)
			.limit(1)
			.execute();

		if (previousTitleActivity.length === 0) {
			// Also check if they have any evaluations in this title
			const previousEvaluations = await db
				.selectFrom("evaluations as e")
				.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
				.innerJoin("chapters as c", "lo.chapterId", "c.id")
				.select("e.id")
				.where("c.titleId", "=", chapter.titleId)
				.where("e.userId", "=", session.userId)
				.limit(1)
				.execute();

			if (previousEvaluations.length === 0) {
				await trackAnalytics("title_started", session.userId, {
					titleId: chapter.titleId,
					chapterId,
				});
			}
		}

		let streamedKnowledgeGap = false;

		operations.stream.chapterAssessment(params, {
			onError: (error) => {
				logError("Error in chapter assessment LLM stream", error);
				throw error;
			},
			onDelta: async (delta) => {
				// knowledge gap is finished streaming when learning objectives start
				if (streamedKnowledgeGap) return;
				streamedKnowledgeGap = delta.learningObjectives !== undefined;
				await db
					.updateTable("chapterAssessments")
					.set({
						score: delta.score ?? null,
						knowledgeGap: delta.knowledgeGap ?? "",
					})
					.where("id", "=", assessmentId)
					.execute();
				if (delta.knowledgeGap)
					publishChapterCompletionUpdate({
						userId: session.userId,
						chapterId,
						knowledgeGap: delta.knowledgeGap,
						isComplete: streamedKnowledgeGap,
					});
			},
			onComplete: async (parsed) => {
				await db.transaction().execute(async (trx) => {
					await Promise.all(
						parsed.learningObjectives
							.map((lo) => ({
								...lo,
								loId: learningObjectives.find((l) => l.name === lo.name)?.id,
							}))
							.map(async (lo) => {
								// TODO: Handle the unlikely case where the lo is not found
								if (!lo.loId) return;
								await trx
									.insertInto("evaluations")
									.values({
										loId: lo.loId,
										userId: session.userId,
										// make sure assessment is more recent activity
										gradedAt: lo.shouldNotStudy
											? new Date(Date.now() - 1000 * 60)
											: null,
										score: lo.shouldNotStudy ? lo.score : null,
										knowledgeGap: lo.knowledgeGap,
									})
									.execute();
								// create lesson and questions in background for each learning objective
								// that the LLM says the user should study
								if (!lo.shouldNotStudy)
									queueLessonsJob(lo.loId, session.userId);
							}),
					);
				});
			},
		});
	} catch (error) {
		logError("Error in createChapterAssessment", error);
	}
}
