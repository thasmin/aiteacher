import { createServerFn, json } from "@tanstack/react-start";
import { sql } from "bun";
import { z } from "zod";
import { getSession } from "./auth";
import getFlashcards from "./openai/getFlashcards";
import getQuestions, { type Question } from "./openai/getQuestion";

interface TitleData {
	id: number;
	name: string;
}

export const loadTitle = createServerFn({ method: "GET" })
	.validator((titleId: number) => titleId)
	.handler(async (ctx) => {
		const titleData: TitleData[] = await sql`
		SELECT t.id id, t.name name FROM titles t WHERE c.id = ${ctx.data}
		`;
		if (!titleData[0])
			throw new Error("error loading title: No title data found");
		return titleData[0];
	});

interface ChapterData {
	title_id: number;
	title_name: string;
	author: string;
	chapter_id: number;
	chapter_num: number;
	chapter_name: string;
}

export const loadChapter = createServerFn({ method: "GET" })
	.validator((chapterId: number) => chapterId)
	.handler(async (ctx) => {
		const titleData: ChapterData[] = await sql`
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

interface GetLO {
	chapter_name: string;
	chapter_num: number;
	title_name: string;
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
	has_lesson: boolean;
}

interface LO {
	id: number;
	chapterName: string;
	chapterNum: number;
	titleName: string;
	name: string;
	description: string;
	answerId: number | null;
	score: number | null;
	hasLesson: boolean;
}
export const loadLO = createServerFn({ method: "GET" })
	.validator((data: { loId: number }) => data.loId)
	.handler(
		async ({
			data: loId,
		}): Promise<{ question: Question | null; lo: LO | null }> => {
			const data: GetLO[] = await sql`
			SELECT 
				c.name chapter_name, c.num chapter_num, t.name title_name,
				lo.id lo_id, lo.name lo_name, lo.description lo_description,
				e.lesson IS NOT NULL as has_lesson,
				q.id question_id, q.text question_text, q.type, q.options, q.correct_option,
				a.id answer_id, a.score
			FROM learning_objectives lo
			JOIN chapters c ON c.id = lo.chapter_id
			JOIN titles t ON t.id = c.title_id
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
				chapterName: loData.chapter_name,
				chapterNum: loData.chapter_num,
				titleName: loData.title_name,
				name: loData.lo_name,
				description: loData.lo_description,
				answerId: loData.answer_id || null,
				score: loData.score || null,
				hasLesson: loData.has_lesson,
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

export const loadFlashcards = createServerFn({ method: "GET" })
	.validator((data: unknown) => z.object({ answerId: z.number() }).parse(data))
	.handler(async ({ data: { answerId } }) => {
		const session = await getSession();
		if (!session) {
			console.error("No session found");
			return { answer: null, flashcards: [] };
		}
		return getFlashcards(answerId);
	});

export const updateUserRole = createServerFn({ method: "POST" })
	.validator(
		z.object({ userId: z.string(), role: z.enum(["student", "admin"]) }),
	)
	.handler(async ({ data: { userId, role } }) => {
		const currentUser = await getSession();
		if (!currentUser || currentUser.role !== "admin")
			throw json({ message: "Unauthorized" }, { status: 403 });
		await sql`UPDATE users SET role = ${role} WHERE id = ${userId}`;
		return { success: true };
	});

// Get all available titles
export const getTitles = createServerFn({ method: "GET" }).handler(async () => {
	const session = await getSession();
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
		const session = await getSession();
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
