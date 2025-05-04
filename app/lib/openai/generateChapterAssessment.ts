import { getSession } from "../auth";
import db from "../db/db";
import { latitude } from "./common";

interface Response {
	score: number;
	learningObjectives: {
		name: string;
		score: number;
		lesson: string;
	}[];
}

export default async function createChapterAssessment(
	chapterId: number,
	answer: string,
) {
	const session = await getSession();
	if (!session) throw new Error("createChapterAssessment: No session found");
	const chapters = await db
		.selectFrom("chapters as c")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.select([
			"c.num as chapterNum",
			"c.name as chapterName",
			"c.question",
			"c.titleId",
			"t.name as titleName",
			"author",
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
			? (result.response.object as Response)
			: null;
	if (!parsed)
		throw new Error("createChapterAssessment: No response from Latitude");
	await db.transaction().execute(async (trx) => {
		await trx
			.deleteFrom("chapterAssessments")
			.where("chapterId", "=", chapterId)
			.where("userId", "=", session.userId)
			.execute();
		await trx
			.insertInto("chapterAssessments")
			.values({
				chapterId,
				userId: session.userId,
				answer,
				score: parsed.score,
			})
			.execute();
		for (let i = 0; i < parsed.learningObjectives.length; i++) {
			const e = parsed.learningObjectives[i];
			const lo = await trx
				.selectFrom("learningObjectives")
				.select(["id"])
				.where("chapterId", "=", chapterId)
				.where("name", "=", e.name)
				.executeTakeFirst();
			if (lo)
				await trx
					.insertInto("evaluations")
					.values({
						loId: lo?.id,
						userId: session.userId,
						lesson: e.lesson,
						score: e.score,
						gradedAt: new Date(),
					})
					.execute();
		}
	});
}
