import { Database } from "bun:sqlite";
import { zodResponseFormat } from "openai/helpers/zod";
import { z } from "zod";
import openai from "./common";
import { getChapterContent, getSession } from "../utils";
import { getCookie } from "@tanstack/start/server";

interface Question {
	rowid: number;
	text: string;
}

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
	answerId: number | null;
	feedback: string | null;
	score: number | null;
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
	const session = getSession(getCookie("aitSession"));
	if (!session) {
		console.error("No session found");
		return null;
	}
	const db = new Database("data/aiteacher.db", { strict: true });
	db.exec("PRAGMA journal_mode = WAL;");
	const data = db
		.query<GetQuestion, { loId: number; userId: number }>(
			[
				"SELECT lo.rowid loId, lo.name loName, lo.description loDescription, lo.chapterId,",
				"q.rowid questionId, q.text questionText, a.rowid answerId, a.feedback, a.score,",
				"c.num chapterNum, c.name chapterName, t.rowid titleId, t.name titleName, t.author author",
				"FROM learningObjectives lo",
				"LEFT JOIN questions q ON lo.rowid = q.loId",
				"LEFT JOIN answers a ON q.rowid = a.questionId",
				"JOIN chapters c ON lo.chapterId = c.rowid",
				"JOIN titles t ON c.titleId = t.rowid",
				"WHERE lo.rowid = :loId and lo.userId = :userId",
				"ORDER BY q.rowid DESC, a.rowid DESC LIMIT 1",
			].join(" "),
		)
		.get({ loId, userId: session.userId });
	if (!data) {
		console.error("No learning objective found");
		return null;
	}

	// the student needs to answer the question before getting a new one
	if (data.questionId && !data.score) {
		return { rowid: data.questionId, text: data.questionText };
	}

	const chapterContent = await getChapterContent({
		titleId: data.titleId,
		num: data.chapterNum,
	});
	const scoreMessage =
		data.score && data.feedback
			? `The student's last answer to a question for this learning objective received a score of ${data.score} and feedback of "${data.feedback}".`
			: "You don't know how much the student knows about this learning objective.";
	const content = [
		`You're teaching chapter ${data.chapterNum} of ${data.titleName} by ${data.author}.\n`,
		chapterContent ? `The content of the chapter is:\n${chapterContent}\n` : "",
		`Your student is trying to learn the learning objective "${data.loName}"`,
		`which is defined as "${data.loDescription}".`,
		scoreMessage,
		"What is a good question to ask them?",
	].join(" ");
	const completion = await openai.chat.completions.create({
		model: "gpt-4o-mini",
		messages: [{ role: "user", content }],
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
