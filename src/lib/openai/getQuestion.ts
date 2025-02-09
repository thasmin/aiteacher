export const prerender = false;

import { Database } from "bun:sqlite";
import { zodResponseFormat } from "openai/helpers/zod";
import { z } from "zod";
import openai from "./common";
import type { Question } from "../../types";
import { getChapterContent } from "../utils";

const QuestionEvent = z.object({
	question: z.object({
		text: z.string(),
	}),
});

interface GetQuestion {
	loId: number;
	loName: string;
	loDescription: string;
	questionId: number;
	questionText: string;
	chapterId: number;
	chapterNum: number;
	chapterName: string;
	titleId: number;
	titleName: string;
	author: string;
}

export default async function getQuestion(
	loId: number,
): Promise<Question | null> {
	const db = new Database("data/aiteacher.db", { strict: true });
	db.exec("PRAGMA journal_mode = WAL;");
	const data = db
		.query<GetQuestion, { loId: number }>(
			[
				"SELECT lo.rowid loId, lo.name loName, lo.description loDescription, lo.chapterId,",
				"q.rowid questionId, q.text questionText,",
				"c.num chapterNum, c.name chapterName, t.name titleName, t.author author",
				"FROM learningObjectives lo",
				"LEFT JOIN questions q ON lo.rowid = q.loId",
				"JOIN chapters c ON lo.chapterId = c.rowid",
				"JOIN titles t ON c.titleId = t.rowid",
				"WHERE lo.rowid = :loId and lo.userId = 1",
			].join(" "),
		)
		.get({ loId });
	if (!data) {
		console.error("No learning objective found");
		return null;
	}

	if (data.questionId) {
		return { rowid: data.questionId, text: data.questionText };
	}

	const chapterContent = await getChapterContent({
		titleId: data.titleId,
		num: data.chapterNum,
	});
	const completion = await openai.chat.completions.create({
		model: "gpt-4o-mini",
		messages: [
			{
				role: "user",
				content: [
					`You're teaching chapter ${data.chapterNum} of ${data.titleName} by ${data.author}.\n`,
					chapterContent
						? `The content of the chapter is:\n${chapterContent}\n`
						: "",
					`Your student is trying to learn the learning objective "${data.loName}"`,
					`which is defined as "${data.loDescription}".`,
					"You don't know how much the student knows about this learning objective.",
					"What is a good question to ask them?",
				].join(" "),
			},
		],
		response_format: zodResponseFormat(QuestionEvent, "event"),
	});
	const message = completion.choices[0].message;
	const parsed = QuestionEvent.safeParse(JSON.parse(message.content ?? "[]"));
	if (!parsed.success) {
		console.error(parsed.error);
		return null;
	}
	const insert = db
		.query("INSERT INTO questions(loId, userId, text) VALUES(:loId, 1, :text)")
		.run({
			loId: data.loId,
			text: parsed.data.question.text,
		});
	return {
		rowid: insert.lastInsertRowid as number,
		text: parsed.data.question.text,
	};
}
