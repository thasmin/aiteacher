import { getCookie } from "@tanstack/react-start/server";
import { sql } from "bun";
import { zodResponseFormat } from "openai/helpers/zod";
import { z } from "zod";
import { getUser } from "../utils";
import openai from "./common";
import { getResourceContent } from "./utils";

const LOEvent = z.object({
	learningObjectives: z.array(
		z.object({
			name: z.string(),
			description: z.string(),
		}),
	),
});

interface ChapterData {
	title_id: number;
	title_name: string;
	author: string;
	chapter_name: string;
	num: number;
	lo_id: number | null;
	lo_name: string | null;
	lo_description: string | null;
}

export default async function generateLOs(chapterId: number) {
	const user = await getUser(getCookie("aitSession"));
	if (user?.role !== "admin") throw new Error("cannot get los: not admin");
	const chapters: ChapterData[] = await sql`
		SELECT t.id title_id, t.name title, author, num, c.name chapter_name, lo.id lo_id, lo.name lo_name, lo.description lo_description
		FROM chapters c JOIN titles t on c.title_id = t.id
		LEFT JOIN learning_objectives lo on lo.chapter_id = c.id
		WHERE c.id = ${chapterId}
	`;
	if (chapters.length === 0) {
		console.error("No chapter found");
		return null;
	}

	const { title_name, author, chapter_name, num } = chapters[0];
	const resourceContent: string[] = await getResourceContent(
		`Chapter ${num} called ${chapter_name} in ${title_name} by ${author}`,
	);
	const content = [
		`You're teaching chapter ${num} of ${title_name} by ${author}.`,
		resourceContent
			? `Some relevant content in the chapter is:\n${resourceContent.join("\n")}`
			: "",
		"What are the learning objectives that the student should learn for this chapter?",
		"There are many other chapters in this title, so these learning objectives should be specific to this chapter.",
	].join("\n");
	const completion = await openai.chat.completions.create({
		model: "o3-mini",
		messages: [{ role: "user", content }],
		response_format: zodResponseFormat(LOEvent, "event"),
	});
	const message = completion.choices[0].message;
	const parsed = LOEvent.safeParse(JSON.parse(message.content ?? "[]"));
	if (!parsed.success) {
		console.error(parsed.error);
		return null;
	}

	const ret: number[] = await sql.begin(async (tx) => {
		await tx`UPDATE learning_objectives SET deleted = true WHERE chapter_id = ${chapterId}`;
		const inserts: { id: number }[] = await Promise.all(
			parsed.data.learningObjectives.map(
				(lo) =>
					tx`
						INSERT INTO learning_objectives(chapter_id, name, description)
						VALUES(${chapterId}, ${lo.name}, ${lo.description})
						RETURNING id
					`,
			),
		);
		console.log("inserts", inserts);
		return inserts.map((i) => i.id);
	});
	return parsed.data.learningObjectives.map((lo, index) => ({
		loId: ret[index] ?? -1,
		loName: lo.name,
		loDescription: lo.description,
	}));
}
