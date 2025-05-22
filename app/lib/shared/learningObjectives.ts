import { json } from "@tanstack/react-start";
import { getSession } from "../auth";
import db from "../db/db";
import getQuestions, { type Question } from "../openai/getQuestion";

export interface LO {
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

export async function getLearningObjective(
	titleSlug: string,
	chapterSlug: string,
	loSlug: string,
): Promise<{ question: Question | null; lo: LO | null }> {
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
		.where("lo.slug", "=", loSlug)
		.where("c.slug", "=", chapterSlug)
		.where("t.slug", "=", titleSlug)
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
		const newQuestions = await getQuestions(loData.loId);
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
}

export async function getLearningObjectiveAnswers(
	titleSlug: string,
	chapterSlug: string,
	loSlug: string,
) {
	const session = await getSession();
	if (!session) throw json({ error: "No session found" }, { status: 401 });

	const evl = await db
		.selectFrom("learningObjectives as lo")
		.innerJoin("chapters as c", "lo.chapterId", "c.id")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.innerJoin("evaluations as e", "lo.id", "e.loId")
		.select([
			"lo.id as loId",
			"lo.name",
			"lo.description",
			"e.id as evalId",
			"e.lesson",
		])
		.where("lo.slug", "=", loSlug)
		.where("c.slug", "=", chapterSlug)
		.where("t.slug", "=", titleSlug)
		.where("e.userId", "=", session.userId)
		.orderBy("e.id", "desc")
		.limit(1)
		.executeTakeFirstOrThrow();

	const qData = await db
		.selectFrom("evaluations as e")
		.innerJoin("questions as q", "e.id", "q.evalId")
		.innerJoin("answers as a", "q.id", "a.questionId")
		.select([
			"q.id as questionId",
			"q.text as questionText",
			"q.type",
			"q.options",
			"q.correctOption",
			"a.id as answerId",
			"a.answerText",
			"a.selectedOption",
			"a.isCorrect",
			"a.score",
			"a.feedback",
		])
		.where("e.id", "=", evl.evalId)
		.where("e.userId", "=", session.userId)
		.orderBy("q.id", "asc")
		.execute();

	const lo = {
		id: evl.loId,
		name: evl.name,
		description: evl.description,
		lesson: evl.lesson,
	};

	const questions = qData.map((d) => ({
		id: d.questionId ?? -1,
		text: d.questionText,
		type: d.type,
		options: d.options,
		correctOption: d.correctOption,
		answerId: d.answerId,
		answerText:
			d.type === "short_answer"
				? d.answerText
				: (d.options?.[d.selectedOption ?? 0] ?? ""),
		selectedOption: d.selectedOption,
		isCorrect: d.isCorrect,
		score: d.score,
		feedback: d.feedback,
	}));

	return { questions, lo };
}
