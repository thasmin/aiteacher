import { z } from "zod";
import { getSession } from "../auth";
import db from "../db/db";
import { callOpenAI } from "./common";

interface ChapterData {
	titleId: number;
	titleName: string;
	author: string;
	chapterName: string;
	num: number;
	loId: number | null;
	loName: string | null;
	loDescription: string | null;
}

export default async function generateLOs(chapterId: number) {
	const user = await getSession();
	if (user?.role !== "admin") throw new Error("cannot get los: not admin");

	const chapters = await db
		.selectFrom("chapters as c")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.leftJoin("learningObjectives as lo", "lo.chapterId", "c.id")
		.select([
			"t.id as titleId",
			"t.name as titleName",
			"author",
			"num",
			"c.name as chapterName",
			"lo.id as loId",
			"lo.name as loName",
			"lo.description as loDescription",
		])
		.where("c.id", "=", chapterId)
		.execute();
	if (chapters.length === 0) {
		console.error("No chapter found");
		return null;
	}

	const { titleName, author, chapterName, num } = chapters[0];
	const content = [
		`You're teaching chapter ${num} of ${titleName} by ${author}.`,
		"What are the learning objectives that the student should learn for this chapter?",
		"There are many other chapters in this title, so these learning objectives should be specific to this chapter.",
	].join("\n");
	const responseType = z.object({
		learningObjectives: z.array(
			z.object({
				name: z.string(),
				description: z.string(),
			}),
		),
	});
	const parsed = await callOpenAI(content, responseType, {
		userId: user.id,
		queryKey: ["generateLOs", chapterId],
	});

	const ret: number[] = await db.transaction().execute(async (trx) => {
		await trx
			.updateTable("learningObjectives")
			.set({ deleted: true })
			.where("chapterId", "=", chapterId)
			.execute();

		const insertResults: number[] = [];
		for (let i = 0; i < parsed.learningObjectives.length; i++) {
			const lo = parsed.learningObjectives[i];
			const result = await trx
				.insertInto("learningObjectives")
				.values({
					chapterId,
					name: lo.name,
					description: lo.description,
					userId: user.id,
					num: i,
				})
				.returning("id")
				.executeTakeFirstOrThrow();

			insertResults.push(result.id);
		}

		return insertResults;
	});
	return parsed.learningObjectives.map((lo, index) => ({
		loId: ret[index] ?? -1,
		loName: lo.name,
		loDescription: lo.description,
	}));
}
