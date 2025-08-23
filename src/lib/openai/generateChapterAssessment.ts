import { getBoss } from "../../workers/pgBoss";
import db from "../db/db";
import { latitude } from "./common";

interface LLMResponse {
	score: number;
	learningObjectives: {
		name: string;
		score: number;
		shouldNotStudy: boolean;
		knowledgeGap: string;
	}[];
}

export default async function createChapterAssessment(
	session: { userId: string },
	chapterId: number,
	answer: string,
) {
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
	const result = await latitude.prompts.run("create-chapter-assessment", {
		versionUuid: "a711484b-a5fb-452b-82f1-07d45c4e6069",
		parameters: {
			titleName: chapter.titleName,
			chapterName: chapter.chapterName,
			question: chapter.question,
			answer: answer,
			loDescriptions: learningObjectives
				.map(
					(lo) =>
						`Learning objective ${lo.num + 1} is called "${lo.name}" and can be described by "${lo.description}"`,
				)
				.join("\n"),
		},
	});

	const parsed =
		result?.response.streamType === "object"
			? (result.response.object as LLMResponse)
			: null;
	if (!parsed)
		throw new Error("createChapterAssessment: No response from Latitude");

	await db.transaction().execute(async (trx) => {
		await trx
			.deleteFrom("chapterAssessments")
			.where("chapterId", "=", chapterId)
			.where("userId", "=", session.userId)
			.execute();
		await Promise.all(
			parsed.learningObjectives
				.map((lo) => ({
					...lo,
					loId: learningObjectives.find((l) => l.name === lo.name)?.id,
				}))
				// TODO: Handle the unlikely case where the lo is not found
				.filter((lo) => !!lo.loId)
				.map((lo) =>
					trx
						.insertInto("evaluations")
						.values({
							loId: lo.loId ?? 0,
							userId: session.userId,
							// make sure assessment is more recent activity
							gradedAt: lo.shouldNotStudy
								? new Date(Date.now() - 1000 * 60)
								: null,
							score: lo.shouldNotStudy ? lo.score : null,
							knowledgeGap: lo.knowledgeGap,
						})
						.execute(),
				),
		);
		await trx
			.insertInto("chapterAssessments")
			.values({
				chapterId,
				userId: session.userId,
				answer,
				score: parsed.score,
			})
			.execute();
	});

	// create lesson and questions in background for each learning objective that the LLM says the user should study
	// TODO: only create for the next suggested learning objective
	const boss = await getBoss();
	for (const lo of learningObjectives.filter(
		(lo) =>
			parsed.learningObjectives.find((l) => l.name === lo.name)
				?.shouldNotStudy === false,
	)) {
		await boss.send({
			name: "llm-queue",
			data: {
				query: "lessons",
				loId: lo.id,
				userId: session.userId,
				timestamp: Date.now(),
			},
		});
	}
}
