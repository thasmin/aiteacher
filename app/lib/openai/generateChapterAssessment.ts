import { Latitude } from "@latitude-data/sdk";
import { z } from "zod";
import { numericIdSchema } from "../apiHelpers";
import { getSession } from "../auth";
import db from "../db/db";

interface Response {
	score: number;
	learningObjectives: {
		name: string;
		description: string;
		score: number;
		initialLesson: string;
	}[];
}

const env = z
	.object({
		LATITUDE_API_KEY: z.string(),
		LATITUDE_PROJECT_ID: numericIdSchema,
	})
	.parse(process.env);
const latitude = new Latitude(env.LATITUDE_API_KEY, {
	projectId: env.LATITUDE_PROJECT_ID,
});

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
	const result = await latitude.prompts.run("create-chapter-assessment", {
		parameters: {
			titleName: chapter.titleName,
			chapterName: chapter.chapterName,
			question: chapter.question,
			answer: answer,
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
		await trx
			.deleteFrom("learningObjectives")
			.where("chapterId", "=", chapterId)
			.where("userId", "=", session.userId)
			.execute();
		for (let i = 0; i < parsed.learningObjectives.length; i++) {
			const lo = parsed.learningObjectives[i];
			await trx
				.insertInto("learningObjectives")
				.values({
					chapterId,
					userId: session.userId,
					num: i,
					name: lo.name,
					description: lo.description,
					initialLesson: lo.initialLesson,
				})
				.execute();
		}
	});
}
