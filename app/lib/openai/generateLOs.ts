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
	const session = await getSession();
	if (session?.role !== "admin") throw new Error("cannot get los: not admin");

	const chapters = await db
		.selectFrom("chapters as c")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.leftJoin("learningObjectives as lo", "lo.chapterId", "c.id")
		.select([
			"t.id as titleId",
			"t.name as titleName",
			"author",
			"c.num",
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

	const { titleName, chapterName } = chapters[0];
	const content = [
		`You are preparing a student to take an exam on ${titleName}. You are an expert in this field.`,
		"The content has been divided into chapters to help the student focus on one subject at a time.",
		`Think about the chapter called ${chapterName} and what the student needs to know to pass the exam.`,
		"Please generate a list of three to five learning objectives for this chapter.",
		"Each learning objective should have a name and a description.",
		"When the student has mastered the learning objectives, they should be able to correctly answer the exam questions that are related to this chapter.",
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
		userId: session.userId,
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
