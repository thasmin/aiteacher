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
import { sql } from "bun";

export const loadUser = createServerFn({
	method: "GET",
}).handler(async () => {
	const session = await getSession(getCookie("aitSession"));
	const user = await getUser(getCookie("aitSession"));
	if (!user || !session) return { session: null, user: null };
	const isSubscribed = await isUserSubscribed(user.id);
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
		const titleData = await sql`
		SELECT t.id id, t.name titleName, author, c.id chapterId, c.num chapterNum, c.name chapterName
		FROM titles t JOIN chapters c ON c.titleId = t.id WHERE c.id = ${ctx.data}
		`;
		if (titleData.length === 0) console.error("No title data found");
		return titleData[0] as TitleData;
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
		const users = await sql`SELECT id FROM users WHERE email = ${email}`;
		if (!users[0]) {
			return new Response("Invalid email", { status: 400 });
		}
		await sql`
		INSERT INTO loginTokens (userId, token, expires)
		VALUES(${users[0].id}, ${token}, ${Date.now() + 1000 * 60 * 60 * 24 * 7})
		`;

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
		const session = await getSession(getCookie("aitSession"));
		if (!session) return [];
		const data: IndexData[] = await sql`
	WITH scores AS (
    SELECT a.id answerId, questionId, loId, score FROM answers a JOIN questions q ON a.questionId = q.id
    GROUP BY a.questionId ORDER BY a.id DESC
  )
  SELECT lo.id loId, lo.name loName, lo.description loDescription, scores.questionId, scores.answerId, scores.score
    FROM chapters c
    JOIN learningObjectives lo on lo.chapterId = c.id
    LEFT JOIN scores ON scores.loId = lo.id
    WHERE chapterId = ${ctx.data.chapterId} AND lo.userId = ${session.userId}
    ORDER BY lo.id
		`;
		return data.map((d) => ({
			id: d.loId,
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
		const data: GetLO[] = await sql`
			SELECT lo.id loId, lo.name loName, lo.description loDescription,
			q.id questionId, q.text questionText, a.id answerId, a.score, 
			(SELECT COUNT(l.id) FROM lessons l WHERE l.answerId = a.id) numLessons
			FROM learningObjectives lo
			LEFT JOIN questions q ON lo.id = q.loId
			LEFT JOIN answers a ON q.id = a.questionId
			WHERE lo.id = ${loId}`;
		if (!data[0]) {
			console.error("Learning objective not found");
			return { question: null, lo: null };
		}
		const lo = {
			id: data[0].loId,
			name: data[0].loName,
			description: data[0].loDescription,
			answerId: data[0].answerId,
			score: data[0].score,
		};
		const question =
			data[0].questionId && data[0].questionText
				? { id: data[0].questionId, text: data[0].questionText }
				: await getQuestion(data[0].loId);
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
		const session = await getSession(getCookie("aitSession"));
		if (!session) {
			console.error("No session found");
			return null;
		}
		const answerId: number = await sql.begin(async (tx) => {
			await tx`DELETE FROM answers WHERE questionId = ${questionId}`;
			const result = await tx`
				INSERT INTO answers(questionId, userId, text)
				VALUES(${questionId}, ${session.userId}, ${answer})
				RETURNING id
			`;
			return result[0].id;
		});
		await getAnswerFeedback(session.userId, answerId);
		throw redirect({ href: `/feedback?answerId=${answerId}` });
	});

export const loadFlashcards = createServerFn({ method: "GET" })
	.validator((data: unknown) => z.object({ answerId: z.number() }).parse(data))
	.handler(async ({ data: { answerId } }) => {
		const session = await getSession(getCookie("aitSession"));
		if (!session) {
			console.error("No session found");
			return { answer: null, flashcards: [] };
		}
		return getFlashcards(session.userId, answerId);
	});

interface GetAnswer {
	answerId: number;
	answerText: string;
	score: number;
	feedback: string;
	nextSteps: string[];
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
		const session = await getSession(getCookie("aitSession"));
		const data: GetAnswer[] = await sql`
			SELECT a.id answerId, a.text answerText, a.score, a.feedback, a.nextSteps,
			q.id questionId, q.text questionText,
			lo.id loId, lo.name loName, lo.description loDescription, lo.chapterId
			FROM answers a
			JOIN questions q ON a.questionId = q.id
			JOIN learningObjectives lo on q.loId = lo.id
			WHERE a.id = ${answerId} and a.userId = ${session?.userId ?? -1}
		`;
		if (!data[0]) {
			console.error("Answer not found");
			return null;
		}
		return {
			answerId: data[0].answerId,
			text: data[0].answerText,
			loName: data[0].loName,
			questionText: data[0].questionText,
			score: data[0].score,
			feedback: data[0].feedback,
			nextSteps: data[0].nextSteps,
		};
	});

const loadLessonArgs = z.object({ answerId: z.number(), step: z.number() });
export const loadLesson = createServerFn({ method: "GET" })
	.validator((data: unknown) => loadLessonArgs.parse(data))
	.handler(async ({ data: { answerId, step } }) => {
		const session = await getSession(getCookie("aitSession"));
		if (!session) {
			console.error("Cannot load lesson: No session found");
			return null;
		}
		const data = await getDBLesson(session.userId, +answerId, step);
		if (!data) {
			console.error("Cannot load lesson: Answer not found");
			return null;
		}
		const stepText = data.nextSteps[step];
		if (!stepText) {
			console.error("Cannot load lesson: Step not found");
			return null;
		}
		let lessonText = data.lessonText;
		if (!lessonText) {
			lessonText = await getLesson(session.userId, data.answerId, step).then(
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
