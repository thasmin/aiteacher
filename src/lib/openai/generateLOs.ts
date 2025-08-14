import { notifyBugsnag } from "../../../postgres/utils";
import { getSession } from "../auth";
import db from "../db/db";
import { openai } from "./common";

interface Response {
	learningObjectives: {
		name: string;
		description: string;
	}[];
}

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
	if (chapters.length === 0) {
		notifyBugsnag("generateLOs: No chapter found");
		return null;
	}

	const result = await openai.chat.completions.create({
		model: "gpt-4o-mini",
		messages: [
			{
				role: "system",
				content: `You are creating learning objectives for a chapter. You must respond with valid JSON in this exact format:
				{"learningObjectives": [{"name": "<objective name>", "description": "<detailed description>"}]}
				
				Title: ${chapters[0].titleName}
				All Chapters: ${chapters.map((c) => c.chapterName).join(", ")}
				Current Chapter: ${chapters.find((c) => c.chapterId === chapterId)?.chapterName}
				
				Create 3-5 specific, measurable learning objectives for this chapter. Each objective should be clear and focused on what students will be able to do after completing the chapter.`,
			},
		],
		temperature: 0.7,
		response_format: { type: "json_object" },
	});

	const content = result.choices[0]?.message?.content;
	if (!content) {
		notifyBugsnag("generateLOs: No response from OpenAI");
		throw new Error("generateLOs: No response from OpenAI");
	}

	let parsed: Response;
	try {
		parsed = JSON.parse(content) as Response;
	} catch (error) {
		notifyBugsnag("generateLOs: Invalid JSON response", error);
		throw new Error("generateLOs: Invalid JSON response from OpenAI");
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
