import crypto from "node:crypto";
import { createServerFn, json } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import nodemailer from "nodemailer";
import type SMTPConnection from "nodemailer/lib/smtp-connection";
import { getSession, getUser } from "./utils";
import { isUserSubscribed } from "./stripe";
import { z } from "zod";
import getQuestions, { type Question } from "./openai/getQuestion";
import { redirect } from "@tanstack/react-router";
import getAnswerFeedback from "./openai/getAnswerFeedback";
import getFlashcards from "./openai/getFlashcards";
import { getDBLesson } from "./db/lesson";
import getLesson from "./openai/getLesson";
import { sql } from "bun";
import getLOs from "./openai/getLOs";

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
	title_id: number;
	title_name: string;
	author: string;
	chapter_id: number;
	chapter_num: number;
	chapter_name: string;
}

export const loadTitle = createServerFn({ method: "GET" })
	.validator((chapterId: number) => chapterId)
	.handler(async (ctx) => {
		const titleData: TitleData[] = await sql`
		SELECT t.id id, t.name title_name, author, c.id chapter_id, c.num chapter_num, c.name chapter_name
		FROM titles t JOIN chapters c ON c.title_id = t.id WHERE c.id = ${ctx.data}
		`;
		if (!titleData[0]) {
			console.error("error loading title: No title data found");
			return null;
		}
		return {
			titleId: titleData[0].title_id,
			titleName: titleData[0].title_name,
			author: titleData[0].author,
			chapterId: titleData[0].chapter_id,
			chapterNum: titleData[0].chapter_num,
			chapterName: titleData[0].chapter_name,
		};
	});

export const sendMagicLink = createServerFn({
	method: "POST",
})
	.validator((data: unknown) => {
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
			throw json({ message: "Invalid email" }, { status: 400 });
		}
		await sql`
		INSERT INTO login_tokens (user_id, token, expires)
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
	lo_id: number;
	lo_name: string;
	lo_description: string;
	question_id: number | null;
	answer_id: number | null;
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
    SELECT a.id answer_id, question_id, lo_id, score
		FROM answers a JOIN questions q ON a.question_id = q.id
    ORDER BY a.id DESC
		LIMIT 1
  )
  SELECT lo.id lo_id, lo.name lo_name, lo.description lo_description, scores.question_id, scores.answer_id, scores.score
    FROM chapters c
    JOIN learning_objectives lo on lo.chapter_id = c.id
    LEFT JOIN scores ON scores.lo_id = lo.id
    WHERE chapter_id = ${ctx.data.chapterId} AND lo.user_id = ${session.userId}
    ORDER BY lo.id
		`;
		return data.map((d) => ({
			id: d.lo_id,
			chapterId: ctx.data.chapterId,
			name: d.lo_name,
			description: d.lo_description,
			answerId: d.answer_id,
			score: d.score,
		}));
	});

interface GetLO {
	lo_id: number;
	lo_name: string;
	lo_description: string;
	question_id: number | null;
	question_text: string;
	type: "short_answer" | "multiple_choice";
	options: string[] | null;
	correct_option: number | null;
	answer_id: number | null;
	score: number | null;
	num_lessons: number;
}

interface LO {
	id: number;
	name: string;
	description: string;
	answerId: number | null;
	score: number | null;
}
export const loadLO = createServerFn({ method: "GET" })
	.validator((data: { loId: number }) => data.loId)
	.handler(
		async ({
			data: loId,
		}): Promise<{ question: Question | null; lo: LO | null }> => {
			const data: GetLO[] = await sql`
			SELECT 
				lo.id lo_id, lo.name lo_name, lo.description lo_description,
				q.id question_id, q.text question_text, q.type, q.options, q.correct_option,
				a.id answer_id, a.score,
				(SELECT COUNT(l.id) FROM lessons l WHERE l.answer_id = a.id) num_lessons
			FROM learning_objectives lo
			LEFT JOIN questions q ON lo.id = q.lo_id
			LEFT JOIN answers a ON q.id = a.question_id
			WHERE lo.id = ${loId}
			ORDER BY q.id DESC, a.id DESC
			LIMIT 1
		`;

			const loData = data[0];
			if (!loData) {
				console.error("Learning objective not found");
				return { question: null, lo: null };
			}
			const lo = {
				id: loData.lo_id,
				name: loData.lo_name,
				description: loData.lo_description,
				answerId: loData.answer_id || null,
				score: loData.score || null,
			};

			let question: null | Question = null;
			if (loData.question_id) {
				if (loData.type === "multiple_choice") {
					question = {
						id: loData.question_id,
						text: loData.question_text,
						type: "multiple_choice",
						options: loData.options ?? [],
						correctOption: loData.correct_option ?? -1,
					};
				} else {
					question = {
						id: loData.question_id,
						text: loData.question_text,
						type: "short_answer",
						options: null,
						correctOption: null,
					};
				}
			} else {
				const newQuestions = await getQuestions(loId);
				if (newQuestions.length === 0) return { question: null, lo: null };

				const newQuestion = newQuestions[0];
				if (newQuestion.type === "multiple_choice") {
					if (!newQuestion.options || newQuestion.correctOption === undefined) {
						console.error("Invalid multiple choice question");
						return { question: null, lo: null };
					}
					question = {
						id: newQuestion.id,
						text: newQuestion.text,
						type: "multiple_choice",
						options: newQuestion.options,
						correctOption: newQuestion.correctOption,
					};
				} else {
					question = {
						id: newQuestion.id,
						text: newQuestion.text,
						type: "short_answer",
						options: null,
						correctOption: null,
					};
				}
			}
			return { question, lo };
		},
	);

const answerQuestionArgs = z.object({
	questionId: z.string().regex(/^\d+$/).transform(Number),
	answer: z.string().nonempty(),
	questionType: z.enum(["short_answer", "multiple_choice"]).optional(),
	selectedOption: z.string().regex(/^\d+$/).transform(Number).optional(),
	correctOption: z.string().regex(/^\d+$/).transform(Number).optional(),
});
export const answerQuestion = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		if (!(data instanceof FormData)) {
			throw new Error("Invalid form data");
		}
		return answerQuestionArgs.parse(Object.fromEntries(data));
	})
	.handler(
		async ({ data: { questionId, answer, questionType, selectedOption } }) => {
			const session = await getSession(getCookie("aitSession"));
			if (!session) {
				console.error("No session found");
				return null;
			}

			const questionData: {
				type: "multiple_choice" | "short_answer";
				correct_option: number;
			}[] = await sql`SELECT * FROM questions WHERE id = ${questionId}`;
			if (!questionData[0]) {
				console.error("Question not found");
				return null;
			}

			let isCorrect: boolean | null = null;
			if (
				questionData[0].type === "multiple_choice" &&
				selectedOption !== undefined
			) {
				isCorrect = selectedOption === questionData[0].correct_option;
			}

			await sql`DELETE FROM answers WHERE question_id = ${questionId}`;
			const result: { id: number }[] = await sql`
				INSERT INTO answers(question_id, user_id, answer_text, selected_option, is_correct)
				VALUES(
					${questionId}, 
					${session.userId}, 
					${questionType === "short_answer" ? answer : null}, 
					${questionType === "multiple_choice" ? selectedOption : null}, 
					${isCorrect}
				)
				RETURNING id
			`;
			const answerId = result[0].id;
			await getAnswerFeedback(answerId);
			throw redirect({ href: `/feedback?answerId=${answerId}` });
		},
	);

export const loadFlashcards = createServerFn({ method: "GET" })
	.validator((data: unknown) => z.object({ answerId: z.number() }).parse(data))
	.handler(async ({ data: { answerId } }) => {
		const session = await getSession(getCookie("aitSession"));
		if (!session) {
			console.error("No session found");
			return { answer: null, flashcards: [] };
		}
		return getFlashcards(answerId);
	});

interface GetAnswer {
	answer_id: number;
	answer_text: string;
	score: number;
	feedback: string;
	next_steps: string[];
	question_id: number;
	question_text: string;
	lo_id: number;
	lo_name: string;
	lo_description: string;
	chapter_id: number;
}
export const loadAnswer = createServerFn({ method: "GET" })
	.validator((data: number) => data)
	.handler(async ({ data: answerId }) => {
		const data: GetAnswer[] = await sql`
			SELECT a.id answer_id, a.answer_text, a.score, a.feedback, a.next_steps,
			q.id question_id, q.text question_text,
			lo.id lo_id, lo.name lo_name, lo.description lo_description, lo.chapter_id
			FROM answers a
			JOIN questions q ON a.question_id = q.id
			JOIN learning_objectives lo on q.lo_id = lo.id
			WHERE a.id = ${answerId}
		`;
		if (!data[0]) {
			console.error("Answer not found");
			return null;
		}
		return {
			answerId: data[0].answer_id,
			text: data[0].answer_text,
			loName: data[0].lo_name,
			questionText: data[0].question_text,
			score: data[0].score,
			feedback: data[0].feedback,
			nextSteps: data[0].next_steps,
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
		const data = await getDBLesson(answerId, step);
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

export const loadAllUsers = createServerFn({ method: "GET" }).handler(
	async () => {
		const user = await getUser(getCookie("aitSession"));
		if (!user || user.role !== "admin")
			return new Response("Unauthorized", { status: 403 });
		const users =
			await sql`SELECT id, name, email, role FROM users ORDER BY name`;
		return users;
	},
);

export const updateUserRole = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		if (!(data instanceof FormData)) throw new Error("Invalid form data");
		const userId = data.get("userId");
		const role = data.get("role");
		if (!userId || !role) throw new Error("Missing required fields");
		return { userId: Number(userId), role: role.toString() };
	})
	.handler(async ({ data: { userId, role } }) => {
		const currentUser = await getUser(getCookie("aitSession"));
		if (!currentUser || currentUser.role !== "admin")
			throw json({ message: "Unauthorized" }, { status: 403 });
		if (!["user", "admin"].includes(role))
			throw json({ message: "Invalid role" }, { status: 400 });
		await sql`UPDATE users SET role = ${role} WHERE id = ${userId}`;
		return { success: true };
	});

// Get all available titles
export const getTitles = createServerFn({ method: "GET" }).handler(async () => {
	const session = await getSession(getCookie("aitSession"));
	if (!session) throw new Error("Unauthorized: No session found");
	const titles: { id: string; name: string; author: string }[] =
		await sql`SELECT id, name, author FROM titles ORDER BY name`;
	return {
		titles: titles.map((t) => ({
			id: t.id,
			name: t.name,
			author: t.author,
		})),
	};
});

// Get chapters for a specific title
export const getChaptersByTitle = createServerFn({ method: "GET" })
	.validator((titleId: number) => titleId)
	.handler(async (ctx) => {
		const session = await getSession(getCookie("aitSession"));
		if (!session) throw new Error("Unauthorized: No session found");
		const chapters: {
			id: string;
			title_id: string;
			num: number;
			name: string;
		}[] =
			await sql`SELECT id, title_id, num, name FROM chapters WHERE title_id = ${ctx.data} ORDER BY num`;
		return {
			chapters: chapters.map((c) => ({
				id: c.id,
				titleId: c.title_id,
				num: c.num,
				name: c.name,
			})),
		};
	});
