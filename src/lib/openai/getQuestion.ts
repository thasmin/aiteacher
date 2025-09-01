import { sql } from "kysely";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { notifyBugsnag } from "../../../postgres/utils";
import db from "../db/db";
import { searchSimilarQuestions } from "../db/practiceExamQuestions";
import { openai } from "./common";

interface Question {
	id: number;
	text: string;
	type: "short_answer" | "multiple_choice";
	options: string[] | null;
}

export default async function generateQuestions(
	loId: number,
	userId: string,
): Promise<Question[]> {
	const { titleName, chapterName, loName, loDescription } = await db
		.selectFrom("learningObjectives as lo")
		.innerJoin("chapters as c", "lo.chapterId", "c.id")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.where("lo.id", "=", loId)
		.select([
			"t.name as titleName",
			"c.name as chapterName",
			"lo.name as loName",
			"lo.description as loDescription",
		])
		.executeTakeFirstOrThrow();

	const latestEval = await db
		.selectFrom("evaluations")
		.select(["id", "gradedAt"])
		.where("loId", "=", loId)
		.where("userId", "=", userId)
		.orderBy("gradedAt", "desc")
		.limit(1)
		.executeTakeFirst();
	if (latestEval && !latestEval.gradedAt) {
		const existingQuestions = await db
			.selectFrom("questions")
			.where("evalId", "=", latestEval.id)
			.orderBy("type", "asc")
			.selectAll()
			.execute();
		if (existingQuestions.length > 0) return existingQuestions;
	}
	let scoreMessage = "";
	if (latestEval) {
		const questions = await db
			.selectFrom("questions as q")
			.leftJoin("answers as a", "q.id", "a.questionId")
			.where("evalId", "=", latestEval.id)
			.orderBy("type", "asc")
			.select([
				"q.text",
				"q.type",
				"q.options",
				"q.correctOption",
				"a.answerText",
			])
			.execute();
		scoreMessage = [
			"The student previously answered questions for this learning objective.",
			...questions.map((q) => {
				if (q.type === "multiple_choice")
					return `Question: ${q.text}\nAnswer: ${q.answerText}\nOptions: ${q.options?.join(", ")}\nCorrect answer: ${q.options?.[q.correctOption ?? 0]}`;
				return `Question: ${q.text}\nAnswer: ${q.answerText}`;
			}),
		].join("\n");
	} else {
		const assessment = await db
			.selectFrom("chapterAssessments as ca")
			.innerJoin("chapters as c", "ca.chapterId", "c.id")
			.innerJoin("learningObjectives as lo", "ca.chapterId", "lo.chapterId")
			.where("ca.userId", "=", userId)
			.where("lo.id", "=", loId)
			.select(["c.question", "ca.answer"])
			.executeTakeFirstOrThrow();
		scoreMessage = [
			"The student previously answered a question for the chapter that contains this learning objective.",
			`Question: ${assessment.question}`,
			`Answer: ${assessment.answer}`,
		].join("\n");
	}

	const titleInfo = await db
		.selectFrom("learningObjectives as lo")
		.innerJoin("chapters as c", "lo.chapterId", "c.id")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.where("lo.id", "=", loId)
		.select(["t.id as titleId"])
		.executeTakeFirstOrThrow();

	// Step 1: Generate lesson content first
	const lessonResult = await openai.responses.parse({
		model: "gpt-5-mini",
		input: `
You're teaching a student preparing for an exam on ${titleName}. They are studying a chapter titled "${chapterName}". Your student aims to master the learning objective "${loName}", which is defined as "${loDescription}".
${scoreMessage}
Please create a comprehensive lesson that addresses the student's knowledge gaps and helps them master the learning objective. The lesson should be directed towards the student and begin with a section outlining their knowledge gap. Avoid including next steps in the lesson. Format the lesson in markdown.
		`,
		temperature: 0.7,
		text: {
			format: zodTextFormat(
				z.object({
					knowledgeGap: z.string(),
					lesson: z.string(),
				}),
				"lesson_content",
			),
		},
	});

	const lessonParsed = lessonResult.output_parsed;
	if (!lessonParsed) {
		notifyBugsnag("getQuestions: No lesson response from OpenAI");
		throw new Error("getQuestions: No lesson response from OpenAI");
	}

	if (!lessonParsed.lesson) {
		notifyBugsnag("getQuestions: No lesson content in response");
		throw new Error("getQuestions: No lesson content in response");
	}

	// Step 2: Use the lesson content to find similar practice questions
	let exampleQuestions = "";
	try {
		const similarQuestions = await searchSimilarQuestions(
			lessonParsed.lesson,
			titleInfo.titleId,
			5,
		);
		if (similarQuestions.length > 0) {
			exampleQuestions = [
				"Here are some example practice questions from the database that are similar to this topic:",
				...similarQuestions.map(
					(q, index) =>
						`Example ${index + 1}:\nQuestion: ${q.questionText}\nA) ${q.answerA}\nB) ${q.answerB}\nC) ${q.answerC}\nD) ${q.answerD}\nE) ${q.answerE}\nCorrect Answer: ${q.correctAnswer.map((a) => String.fromCharCode(64 + a)).join(", ")}`,
				),
				"Please use these as inspiration for the style and quality of questions to generate.",
			].join("\n\n");
		}
	} catch (error) {
		notifyBugsnag("Could not fetch similar practice questions:", error);
		// Continue without examples if there's an error
	}

	// Step 3: Generate questions using the example questions
	const questionsResult = await openai.responses.parse({
		model: "gpt-5-mini",
		input: `
You're teaching a student who is trying to pass an exam on ${titleName}.
They are studying a chapter called "${chapterName}".
Your student is trying to learn the learning objective "${loName}".
which is defined as "${loDescription}".
The lesson generated for them is:
${lessonParsed.lesson}
Please create enough multiple choice questions for this student to test their knowledge of the learning objective.
The multiple choice questions should have 3-5 options where only one is correct.
The multiple choice questions should be challenging to an expert in the subject.
Incorrect options should be similar to the correct option except for a small detail that makes it clearly incorrect.
Here are some similar questions that you can use as a model for the questions you generate. Do not reuse these questions exactly.
${exampleQuestions}
		`,
		temperature: 0.7,
		text: {
			format: zodTextFormat(
				z.object({
					multipleChoiceQuestions: z.array(
						z.object({
							text: z.string(),
							options: z.array(z.string()).length(4),
							correctOption: z.number().min(0).max(3),
						}),
					),
				}),
				"multiple_choice_questions",
			),
		},
	});

	const questionsParsed = questionsResult.output_parsed;
	if (!questionsParsed) {
		notifyBugsnag("getQuestions: No questions response from OpenAI");
		throw new Error("getQuestions: No questions response from OpenAI");
	}

	if (!questionsParsed.multipleChoiceQuestions) {
		throw new Error("getQuestions: No questions in response");
	}

	// Two-phase evaluation lifecycle:
	// Phase 1 (here): Create draft evaluation with lesson/knowledge gap for immediate study
	// Phase 2 (completeEvaluation): Update with final score + create new draft for future study

	const evalId = await db.transaction().execute(async (trx) => {
		// Check if there's already a draft evaluation we can reuse
		let evalId = await db
			.selectFrom("evaluations as e")
			.where("e.userId", "=", userId)
			.where("e.loId", "=", loId)
			.where("e.gradedAt", "is", null)
			.select("id")
			.orderBy("createdAt", "desc")
			.executeTakeFirst()
			.then((e) => e?.id);
		if (evalId) {
			await trx
				.updateTable("evaluations")
				.set({
					lesson: lessonParsed.lesson,
					knowledgeGap: lessonParsed.knowledgeGap,
					gradedAt: null,
				})
				.where("id", "=", evalId)
				.execute();
		} else {
			const evl = await trx
				.insertInto("evaluations")
				.values({
					loId,
					userId,
					lesson: lessonParsed.lesson,
					knowledgeGap: lessonParsed.knowledgeGap,
					gradedAt: null,
				})
				.returning("id")
				.executeTakeFirstOrThrow();
			evalId = evl.id;
		}

		await Promise.all(
			questionsParsed.multipleChoiceQuestions.map((question) =>
				trx
					.insertInto("questions")
					.values({
						evalId,
						text: question.text,
						type: "multiple_choice",
						options: sql`(${JSON.stringify(question.options)})::jsonb`,
						correctOption: question.correctOption,
					})
					.returning("id")
					.executeTakeFirstOrThrow(),
			),
		);
		return evalId;
	});

	return db
		.selectFrom("questions")
		.where("evalId", "=", evalId)
		.orderBy("type", "asc")
		.select(["id", "text", "type", "options"])
		.execute();
}
