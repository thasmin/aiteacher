import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { notifyBugsnag } from "../../../postgres/utils";
import { getSession } from "../auth";
import db from "../db/db";
import { openai } from "./common";

export default async function generateLOs(chapterId: number) {
	const session = await getSession();
	if (session?.role !== "admin") throw new Error("cannot get los: not admin");

	const chapters = await db
		.selectFrom("chapters as c")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.select([
			"t.id as titleId",
			"t.name as titleName",
			"c.id as chapterId",
			"c.name as chapterName",
		])
		.whereRef("t.id", "=", ({ selectFrom }) =>
			selectFrom("chapters").select("titleId").where("id", "=", chapterId),
		)
		.execute();
	if (chapters.length === 0)
		return notifyBugsnag("generateLOs: No chapter found");
	if (!chapters.find((c) => c.chapterId === chapterId))
		return notifyBugsnag("generateLOs: Chapter not found in title");

	const result = await openai.responses.parse({
		model: "gpt-5-mini",
		input: `
You are preparing a student to take an exam on ${chapters[0].titleName}. You are an expert in this field.
The content has been divided into chapters to help the student focus on one subject at a time.
The list of chapters is: ${chapters.map((c) => c.chapterName).join(", ")}.
Think about the chapter called ${chapters.find((c) => c.chapterId === chapterId)?.chapterName} and what the student needs to know to pass the exam.
Please generate a list of three to five learning objectives for this chapter. Try to minimize the number of learning objectives.
The learning objectives should be specific to this chapter and should not include information that primarily belongs in another chapter.
Each learning objective should have a name and a description.
When the student has mastered the learning objectives, they should be able to correctly answer the exam questions that are related to this chapter.
There are many other chapters in this title, so these learning objectives should be specific to this chapter.
		`,
		temperature: 0.7,
		text: {
			format: zodTextFormat(
				z.object({
					learningObjectives: z.array(
						z.object({
							name: z.string(),
							description: z.string(),
						}),
					),
				}),
				"learning_objectives",
			),
		},
	});

	const parsed = result.output_parsed;
	if (!parsed) {
		notifyBugsnag("generateLOs: No response from OpenAI");
		throw new Error("generateLOs: No response from OpenAI");
	}

	if (!parsed.learningObjectives) {
		notifyBugsnag("generateLOs: No learning objectives in response");
		throw new Error("generateLOs: No learning objectives in response");
	}

	const ret: number[] = await db.transaction().execute(async (trx) => {
		await trx
			.updateTable("learningObjectives")
			.set({ deleted: true })
			.where("chapterId", "=", chapterId)
			.execute();
		const insertResults: number[] = [];
		for (let i = 0; i < parsed.learningObjectives.length; i++) {
			const lo = parsed.learningObjectives[i];
			const name = lo.name.endsWith(".")
				? lo.name.substring(0, lo.name.length - 1)
				: lo.name;
			const result = await trx
				.insertInto("learningObjectives")
				.values({
					chapterId,
					name,
					slug: name.replaceAll(" ", "-").toLowerCase(),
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
