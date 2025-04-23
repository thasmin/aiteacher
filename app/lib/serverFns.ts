import { createServerFn, json } from "@tanstack/react-start";
import { z } from "zod";
import { getSession } from "./auth";
import db from "./db/db";
import getFlashcards from "./openai/getFlashcards";
import getQuestions, { type Question } from "./openai/getQuestion";

export const loadTitle = createServerFn({ method: "GET" })
	.validator((titleId: number) => titleId)
	.handler(async (ctx) =>
		db
			.selectFrom("titles")
			.select(["id", "name"])
			.where("id", "=", ctx.data)
			.executeTakeFirstOrThrow(),
	);

export const loadChapter = createServerFn({ method: "GET" })
	.validator((chapterId: number) => chapterId)
	.handler(async (ctx) =>
		db
			.selectFrom("chapters as c")
			.innerJoin("titles as t", "c.titleId", "t.id")
			.select([
				"t.id as titleId",
				"t.name as titleName",
				"author",
				"c.id as chapterId",
				"c.num as chapterNum",
				"c.name as chapterName",
			])
			.where("c.id", "=", ctx.data)
			.executeTakeFirstOrThrow(),
	);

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
			const loData = await db
				.selectFrom("learningObjectives as lo")
				.innerJoin("chapters as c", "lo.chapterId", "c.id")
				.innerJoin("titles as t", "c.titleId", "t.id")
				.leftJoin("evaluations as e", "lo.id", "e.loId")
				.leftJoin("questions as q", "e.id", "q.evalId")
				.leftJoin("answers as a", "q.id", "a.questionId")
				.select((eb) => [
					"c.name as chapterName",
					"c.num as chapterNum",
					"t.name as titleName",
					"lo.id as loId",
					"lo.name as loName",
					"lo.description as loDescription",
					eb("e.lesson", "is not", null).as("hasLesson"),
					"q.id as questionId",
					"q.text as questionText",
					"q.type",
					"q.options",
					"q.correctOption",
					"a.id as answerId",
					"a.score",
				])
				.where("lo.id", "=", loId)
				.orderBy("q.id", "desc")
				.orderBy("a.id", "desc")
				.executeTakeFirstOrThrow();
			const lo = {
				id: loData.loId,
				chapterName: loData.chapterName,
				chapterNum: loData.chapterNum,
				titleName: loData.titleName,
				name: loData.loName,
				description: loData.loDescription,
				answerId: loData.answerId || null,
				score: loData.score || null,
				hasLesson: !!loData.hasLesson,
			};

			let question: null | Question = null;
			if (loData.questionId) {
				if (loData.type === "multiple_choice") {
					question = {
						id: loData.questionId,
						text: loData.questionText ?? "",
						type: "multiple_choice",
						options: loData.options ?? [],
						correctOption: loData.correctOption ?? -1,
					};
				} else {
					question = {
						id: loData.questionId,
						text: loData.questionText ?? "",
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
		await db.updateTable("users").set({ role }).where("id", "=", userId);
		return { success: true };
	});

export const getTitles = createServerFn({ method: "GET" }).handler(async () => {
	const session = await getSession();
	if (!session) throw new Error("Unauthorized: No session found");
	return db
		.selectFrom("titles")
		.select(["id", "name", "author"])
		.orderBy("name")
		.execute();
});

export const getChaptersByTitle = createServerFn({ method: "GET" })
	.validator((titleId: number) => titleId)
	.handler(async (ctx) => {
		const session = await getSession();
		if (!session) throw new Error("Unauthorized: No session found");
		return db
			.selectFrom("chapters")
			.select(["id", "titleId", "num", "name"])
			.where("titleId", "=", ctx.data)
			.orderBy("num")
			.execute();
	});
