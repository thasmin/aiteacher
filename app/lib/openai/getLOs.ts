import { Database } from "bun:sqlite";
import { z } from "zod";
import { zodResponseFormat } from "openai/helpers/zod";
import openai from "./common";
import { getChapterContent, getUser } from "../utils";
import { getCookie } from "@tanstack/start/server";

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
	const db = new Database("data/aiteacher.db", { strict: true });
	db.exec("PRAGMA journal_mode = WAL;");
	const user = getUser(getCookie("aitSession"));
	if (!user) {
		console.error("No user found");
		return null;
	}
	const chapter = db
		.query<ChapterData, { chapterId: number; userId: number }>(
			[
				"SELECT t.rowid titleId, t.name title, author, num, lo.rowid loId, lo.name loName, lo.description loDescription",
				"FROM chapters c JOIN titles t on c.titleId = t.rowid",
				"LEFT JOIN learningObjectives lo on lo.chapterId = c.rowid AND lo.userId = :userId",
				"WHERE c.rowid = :chapterId",
			].join(" "),
		)
		.all({ chapterId, userId: user.rowid });
	if (chapter.length === 0) {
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

	const { titleId, titleName, author, num } = chapter[0];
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

	const insertQuery = db.prepare(
		"INSERT INTO learningObjectives (userId, chapterId, name, description) VALUES (:userId, :chapterId, :name, :description)",
	);
	const updateLOs = db.transaction(
		(los: typeof parsed.data.learningObjectives) => {
			db.exec(
				"DELETE FROM learningObjectives WHERE chapterId = ? and userId = ?",
				[chapterId, user.rowid],
			);
			return los.map((lo) =>
				insertQuery.run({
					userId: user.rowid,
					chapterId,
					name: lo.name,
					description: lo.description,
				}),
			);
		},
	);
	const ret = updateLOs(parsed.data.learningObjectives);
	console.log("ret", ret);
	return parsed.data.learningObjectives.map((lo, index) => ({
		loId: ret[index] ?? "",
		loName: lo.name,
		loDescription: lo.description,
	}));
}
