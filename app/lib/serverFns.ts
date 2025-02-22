import { Database } from "bun:sqlite";
import crypto from "node:crypto";
import { createServerFn } from "@tanstack/start";
import { getCookie } from "@tanstack/start/server";
import nodemailer from "nodemailer";
import type SMTPConnection from "nodemailer/lib/smtp-connection";
import { getSession, getUser } from "./utils";
import { isUserSubscribed } from "./stripe";
import { z } from "zod";
import getQuestion from "./openai/getQuestion";
import { redirect } from "@tanstack/react-router";
import getAnswerFeedback from "./openai/getAnswerFeedback";
import getFlashcards from "./openai/getFlashcards";
import { getDBLesson } from "./db/lesson";
import getLesson from "./openai/getLesson";

export const loadUser = createServerFn({
	method: "GET",
}).handler(async () => {
	const session = getSession(getCookie("aitSession"));
	const user = getUser(getCookie("aitSession"));
	if (!user || !session) return { session: null, user: null };
	const isSubscribed = await isUserSubscribed(user.rowid);
	return { session, user: { ...user, ...isSubscribed } };
});

interface TitleData {
	titleId: number;
	titleName: string;
	author: string;
	chapterId: number;
	chapterNum: number;
	chapterName: string;
}

export const loadTitle = createServerFn({ method: "GET" })
	.validator((chapterId: number) => chapterId)
	.handler(async (ctx) => {
		const db = new Database("data/aiteacher.db", { strict: true });
		db.exec("PRAGMA journal_mode = WAL;");
		const titleData = db
			.query<TitleData, { chapterId: number }>(
				[
					"SELECT t.rowid, t.name titleName, author, c.rowid chapterId, c.num chapterNum, c.name chapterName",
					"FROM titles t JOIN chapters c ON c.titleId = t.rowid WHERE c.rowid = :chapterId",
				].join(" "),
			)
			.get({ chapterId: ctx.data });
		if (!titleData) console.error("No title data found");
		return titleData;
	});

export const sendMagicLink = createServerFn({
	method: "POST",
})
	.validator((data) => {
		if (!(data instanceof FormData)) throw new Error("Invalid form data");
		const email = data.get("email");
		if (!email) throw new Error("Email is required");
		return { email: email.toString() };
	})
	.handler(async ({ data: { email } }) => {
		const transporter = nodemailer.createTransport({
			host: process.env.SMTP_HOST,
			port: process.env.SMTP_PORT,
			auth: {
				user: process.env.SMTP_USER,
				pass: process.env.SMTP_PASS,
			},
		} as SMTPConnection.Options);

		const token = crypto.randomBytes(32).toString("hex");
		const db = new Database("data/aiteacher.db", { strict: true });
		db.exec("PRAGMA journal_mode = WAL;");
		const userId = db
			.query<{ rowid: number }, { email: string }>(
				"SELECT rowid FROM users WHERE email = :email",
			)
			.get({ email })?.rowid;
		if (!userId) {
			return new Response("Invalid email", { status: 400 });
		}
		db.exec(
			"INSERT INTO loginTokens (userId, token, expires) VALUES (?, ?, ?)",
			[userId, token, Date.now() + 1000 * 60 * 60 * 24 * 7],
		);

		const magicLink = `${process.env.WEBSITE_URL}/magic/${token}`;
		await transporter.sendMail({
			from: '"AI Teacher" <dan@axelby.com>',
			to: email,
			subject: "Your AI Teacher Sign-in Link",
			text: `Click here to sign in: ${magicLink}`,
			html: `<a href="${magicLink}">Click here to sign in</a>`,
		});
	});

interface IndexData {
	loId: number;
	loName: string;
	loDescription: string;
	questionId: number | null;
	answerId: number | null;
	score: number | null;
}
const loadLOsArgs = z.object({
	chapterId: z.number(),
});
export const loadLOs = createServerFn({ method: "GET" })
	.validator((data: unknown) => loadLOsArgs.parse(data))
	.handler(async (ctx) => {
		const session = getSession(getCookie("aitSession"));
		if (!session) return [];
		const db = new Database("data/aiteacher.db", { strict: true });
		db.exec("PRAGMA journal_mode = WAL;");
		let data: IndexData[] = [];
		data = db
			.query<IndexData, { chapterId: number; userId: number }>(
				`WITH scores AS (
    SELECT a.rowid answerId, questionId, loId, score FROM answers a JOIN questions q ON a.questionId = q.rowid
    GROUP BY a.questionId ORDER BY a.rowid DESC
  )
  SELECT lo.rowid loId, lo.name loName, lo.description loDescription, scores.questionId, scores.answerId, scores.score
    FROM chapters c
    JOIN learningObjectives lo on lo.chapterId = c.rowid
    LEFT JOIN scores ON scores.loId = lo.rowid
    WHERE chapterId = :chapterId AND lo.userId = :userId
    ORDER BY lo.rowid`,
			)
			.all({ chapterId: ctx.data.chapterId, userId: session.userId });
		return data.map((d) => ({
			rowid: d.loId,
			chapterId: ctx.data.chapterId,
			name: d.loName,
			description: d.loDescription,
			answerId: d.answerId,
			score: d.score,
		}));
	});

interface GetLO {
	loId: number;
	loName: string;
	loDescription: string;
	questionId: number | null;
	questionText: string | null;
	answerId: number | null;
	score: number | null;
	numLessons: number;
}
export const loadLO = createServerFn({ method: "GET" })
	.validator((data: { loId: number }) => data.loId)
	.handler(async ({ data: loId }) => {
		const db = new Database("data/aiteacher.db", { strict: true });
		db.exec("PRAGMA journal_mode = WAL;");
		const sql = [
			"SELECT lo.rowid loId, lo.name loName, lo.description loDescription,",
			"q.rowid questionId, q.text questionText, a.rowid answerId, a.score, ",
			"(SELECT COUNT(l.rowid) FROM lessons l WHERE l.answerId = a.rowid) numLessons",
			"FROM learningObjectives lo",
			"LEFT JOIN questions q ON lo.rowid = q.loId",
			"LEFT JOIN answers a ON q.rowid = a.questionId",
			"WHERE lo.rowid = :loId",
		].join(" ");
		const data = db.query<GetLO, { loId: number }>(sql).get({ loId });
		if (!data) {
			console.error("Learning objective not found");
			return { question: null, lo: null };
		}
		const lo = {
			rowid: data.loId,
			name: data.loName,
			description: data.loDescription,
			answerId: data.answerId,
			score: data.score,
		};
		const question =
			data.questionId && data.questionText
				? { rowid: data.questionId, text: data.questionText }
				: await getQuestion(data.loId);
		return { question, lo };
	});

const answerQuestionArgs = z.object({
	questionId: z.string().regex(/^\d+$/).transform(Number),
	answer: z.string().nonempty(),
});
export const answerQuestion = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		if (!(data instanceof FormData)) {
			throw new Error("Invalid form data");
		}
		return answerQuestionArgs.parse(Object.fromEntries(data));
	})
	.handler(async ({ data: { questionId, answer } }) => {
		const session = getSession(getCookie("aitSession"));
		if (!session) {
			console.error("No session found");
			return null;
		}
		const db = new Database("data/aiteacher.db", { strict: true });
		db.exec("PRAGMA journal_mode = WAL;");
		const insertAnswer = db.transaction((questionId, answer) => {
			db.exec("DELETE FROM answers WHERE questionId = ?", [questionId]);
			const result = db.run(
				"INSERT INTO answers(questionId, userId, text) VALUES(?, ?, ?)",
				[questionId, session.userId, answer],
			);
			return result.lastInsertRowid;
		});
		const answerId = insertAnswer(questionId, answer);
		await getAnswerFeedback(answerId);
		throw redirect({ href: `/feedback?answerId=${answerId}` });
	});

export const loadFlashcards = createServerFn({ method: "GET" })
	.validator((data: unknown) => z.object({ answerId: z.number() }).parse(data))
	.handler(async ({ data: { answerId } }) => getFlashcards(answerId));

interface GetAnswer {
	answerId: number;
	answerText: string;
	score: number;
	feedback: string;
	nextSteps: string;
	questionId: number;
	questionText: string;
	loId: number;
	loName: string;
	loDescription: string;
	chapterId: number;
}
export const loadAnswer = createServerFn({ method: "GET" })
	.validator((data: number) => data)
	.handler(async ({ data: answerId }) => {
		const db = new Database("data/aiteacher.db", { strict: true });
		db.exec("PRAGMA journal_mode = WAL;");
		const sql = [
			"SELECT a.rowid answerId, a.text answerText, a.score, a.feedback, a.nextSteps,",
			"q.rowid questionId, q.text questionText,",
			"lo.rowid loId, lo.name loName, lo.description loDescription, lo.chapterId",
			"FROM answers a",
			"JOIN questions q ON a.questionId = q.rowid",
			"JOIN learningObjectives lo on q.loId = lo.rowid",
			"WHERE a.rowid = :answerId and a.userId = 1",
		].join(" ");
		const data = db
			.query<GetAnswer, { answerId: number }>(sql)
			.get({ answerId });
		if (!data) {
			console.error("Answer not found");
			return null;
		}
		return {
			answerId: data.answerId,
			text: data.answerText,
			loName: data.loName,
			questionText: data.questionText,
			score: data.score,
			feedback: data.feedback,
			nextSteps: JSON.parse(data.nextSteps) as string[],
		};
	});

const loadLessonArgs = z.object({ answerId: z.number(), step: z.number() });
export const loadLesson = createServerFn({ method: "GET" })
	.validator((data: unknown) => loadLessonArgs.parse(data))
	.handler(async ({ data: { answerId, step } }) => {
		const data = getDBLesson(+answerId, step);
		if (!data) {
			console.error("Answer not found");
			return null;
		}
		const stepText = JSON.parse(data.nextSteps)[step];
		if (!stepText) {
			console.error("Step not found");
			return null;
		}
		let lessonText = data.lessonText;
		if (!lessonText) {
			lessonText = await getLesson(data.answerId, step).then(
				(data) => data?.text ?? "",
			);
		}
		return {
			loId: data.loId,
			loName: data.loName,
			questionText: data.questionText,
			answerText: data.answerText,
			stepText,
			lessonText,
		};
	});
