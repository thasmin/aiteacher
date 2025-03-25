import crypto from "node:crypto";
import { createServerFn, json } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { sql } from "bun";
import nodemailer from "nodemailer";
import type SMTPConnection from "nodemailer/lib/smtp-connection";
import { z } from "zod";
import { getDBLesson } from "./db/lesson";
import createEvaluation from "./openai/createEvaluation";
import getAnswerFeedback from "./openai/getAnswerFeedback";
import getFlashcards from "./openai/getFlashcards";
import getLesson from "./openai/getLesson";
import getQuestions, { type Question } from "./openai/getQuestion";
import { isUserSubscribed } from "./stripe";
import { getSession, getUser } from "./utils";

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
	.validator(z.object({ email: z.string().email() }))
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
	score: number | null;
	next_steps: string | null;
}
const loadLOsArgs = z.object({
	chapterId: z.number(),
});
export const loadLOs = createServerFn({ method: "GET" })
	.validator(loadLOsArgs)
	.handler(async (ctx) => {
		const session = await getSession(getCookie("aitSession"));
		if (!session) return [];
		const data: IndexData[] = await sql`
	WITH evals AS (
		SELECT DISTINCT ON (lo_id) id, lo_id, score, next_steps
		FROM evaluations WHERE user_id = ${session.userId} ORDER BY lo_id, id DESC
	)
  SELECT lo.id lo_id, lo.name lo_name, lo.description lo_description, e.score, e.next_steps
    FROM chapters c
    JOIN learning_objectives lo on lo.chapter_id = c.id
		LEFT JOIN evals e ON e.lo_id = lo.id
    WHERE chapter_id = ${ctx.data.chapterId}
    ORDER BY lo.id, e.id DESC`;
		return data.map((d) => ({
			id: d.lo_id,
			chapterId: ctx.data.chapterId,
			name: d.lo_name,
			description: d.lo_description,
			score: d.score,
			nextSteps: JSON.parse(d.next_steps ?? "[]"),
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
			LEFT JOIN evaluations e on lo.id = e.lo_id
			LEFT JOIN questions q ON e.id = q.eval_id
			LEFT JOIN answers a ON q.id = a.question_id
			WHERE lo.id = ${loId}
			ORDER BY q.id DESC, a.id DESC
		`;

			const loData = data[0];
			if (!loData) {
				console.error("loadLO: Learning objective not found");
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

interface QuestionData {
	type: "multiple_choice" | "short_answer";
	correct_option?: number;
}

// TODO: validate that mutiple questions have numeric answers
const answerQuestionArgs = z.array(
	z.object({
		questionId: z.number(),
		answer: z.string().nonempty(),
	}),
);
export const answerQuestions = createServerFn({ method: "POST" })
	.validator(answerQuestionArgs)
	.handler(async ({ data: answers }) => {
		const session = await getSession(getCookie("aitSession"));
		if (!session) throw new Error("No session found");

		const evalIds =
			await sql`SELECT DISTINCT eval_id FROM questions WHERE id IN ${sql(answers.map((a) => a.questionId))}`;
		if (evalIds.length !== 1)
			throw new Error("All questions must be part of the same evaluation");
		const evalId = evalIds[0].eval_id;

		const answerIds = await Promise.all(
			answers.map(async (answer) => {
				const questionData: QuestionData[] =
					await sql`SELECT type, correct_option FROM questions WHERE id = ${answer.questionId}`;
				const question = questionData[0];
				if (!question)
					throw new Error(`Question ${answer.questionId} not found`);

				let isCorrect: boolean | null = null;
				if (
					question.type === "multiple_choice" &&
					answer.answer !== undefined
				) {
					isCorrect = +answer.answer === questionData[0].correct_option;
				}

				await sql`DELETE FROM answers WHERE question_id = ${answer.questionId}`;
				const result: { id: number }[] = await sql`
				INSERT INTO answers(question_id, user_id, answer_text, selected_option, is_correct)
				VALUES(
					${answer.questionId}, 
					${session.userId}, 
					${question.type === "short_answer" ? answer.answer : null}, 
					${question.type === "multiple_choice" ? +answer.answer : null}, 
					${isCorrect}
				)
				RETURNING id
			`;
				return result[0].id;
			}),
		);
		const answerRows = await Promise.all(answerIds.map(getAnswerFeedback));
		await createEvaluation(
			evalId,
			answerRows.filter((a) => a !== null),
		);
	});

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
	.validator(z.object({ userId: z.number(), role: z.enum(["user", "admin"]) }))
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

interface LOQuestion {
	lo_id: number;
	lo_name: string;
	lo_description: string;
	question_id: number | null;
	question_text: string;
	type: "short_answer" | "multiple_choice";
	options: string[] | null;
	correct_option: number | null;
	answer_id: number | null;
	answer_text: string | null;
	selected_option: number | null;
	is_correct: boolean | null;
	score: number | null;
	feedback: string | null;
}
export const loadLOQuestions = createServerFn({ method: "GET" })
	.validator((data: { loId: number }) => data.loId)
	.handler(async ({ data: loId }) => {
		const data: LOQuestion[] = await sql`
			SELECT 
				lo.id lo_id, lo.name lo_name,
				q.id question_id, q.text question_text, q.type, q.options, q.correct_option,
				a.id answer_id, a.answer_text, a.selected_option, a.is_correct, a.score, a.feedback
			FROM learning_objectives lo
			LEFT JOIN evaluations e on lo.id = e.lo_id
			LEFT JOIN questions q ON e.id = q.eval_id
			LEFT JOIN answers a ON q.id = a.question_id
			WHERE lo.id = ${loId}
			ORDER BY q.id ASC
		`;

		if (!data[0])
			throw new Error("loadLOQuestions: Learning objective not found");
		const lo = { id: data[0].lo_id, name: data[0].lo_name };
		const questions = data[0].question_id
			? data.map((d) => ({
					id: d.question_id ?? -1,
					text: d.question_text,
					type: d.type,
					options: d.options,
					correctOption: d.correct_option,
					answerId: d.answer_id,
					answerText:
						d.type === "short_answer"
							? d.answer_text
							: d.options?.[d.selected_option ?? 0],
					selectedOption: d.selected_option,
					isCorrect: d.is_correct,
					score: d.score,
					feedback: d.feedback,
				}))
			: (await getQuestions(loId)).map((q) => ({
					...q,
					answerId: null,
					answerText: null,
					selectedOption: null,
					isCorrect: null,
					score: null,
					feedback: null,
				}));
		return { questions, lo };
	});
