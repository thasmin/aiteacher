import { z } from "zod";
import { zodResponseFormat } from "openai/helpers/zod";
import openai from "./common";
import { getChapterContent, getUser } from "../utils";
import { getCookie } from "@tanstack/start/server";
import { sql } from "bun";

const LOEvent = z.object({
	learningObjectives: z.array(
		z.object({
			name: z.string(),
			description: z.string(),
		}),
	),
});

interface ChapterData {
	titleId: number;
	titleName: string;
	author: string;
	num: number;
	loId: number | null;
	loName: string | null;
	loDescription: string | null;
}

type LO = Pick<ChapterData, "loId" | "loName" | "loDescription">;

export default async function getLOs(chapterId: number): Promise<LO[] | null> {
	const user = await getUser(getCookie("aitSession"));
	if (!user) {
		console.error("No user found");
		return null;
	}
	const chapters: ChapterData[] = await sql`
		SELECT t.id titleId, t.name title, author, num, lo.id loId, lo.name loName, lo.description loDescription
		FROM chapters c JOIN titles t on c.titleId = t.id
		LEFT JOIN learningObjectives lo on lo.chapterId = c.id AND lo.userId = ${user.id}
		WHERE c.id = ${chapterId}
	`;
	if (chapters.length === 0) {
		console.error("No chapter found");
		return null;
	}

	/*
  // uncomment to prevent learning objectives from changing
	if (chapter[0].loId) {
		return chapter.map((c) => ({
			loId: c.loId,
			loName: c.loName,
			loDescription: c.loDescription,
		}));
	}
  */

	const { titleId, titleName, author, num } = chapters[0];
	const chapterContent = await getChapterContent({ titleId, num });
	const content = [
		`You're teaching chapter ${num} of ${titleName} by ${author}.\n`,
		chapterContent ? `The content of the chapter is:\n${chapterContent}\n` : "",
		"What are the learning objectives that the student should learn for this chapter?\n",
	].join(" ");
	const completion = await openai.chat.completions.create({
		model: "gpt-4o-mini",
		messages: [{ role: "user", content }],
		response_format: zodResponseFormat(LOEvent, "event"),
	});
	const message = completion.choices[0].message;
	const parsed = LOEvent.safeParse(JSON.parse(message.content ?? "[]"));
	if (!parsed.success) {
		console.error(parsed.error);
		return null;
	}

	const ret = sql.begin(async (tx) => {
		await tx`DELETE FROM learningObjectives WHERE chapterId = ${chapterId} and userId = ${user.id}`;
		return Promise.all([
			parsed.data.learningObjectives.map(
				(lo) =>
					tx`
						INSERT INTO learningObjectives(userId, chapterId, name, description)
						VALUES(${user.id}, ${chapterId}, ${lo.name}, ${lo.description})
					`,
			),
		]);
	});
	return parsed.data.learningObjectives.map((lo, index) => ({
		loId: ret[index] ?? "",
		loName: lo.name,
		loDescription: lo.description,
	}));
}
