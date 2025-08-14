import { sql } from "kysely";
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

interface LessonResponse {
	lesson: string;
}

interface QuestionsResponse {
	multipleChoiceQuestions: {
		text: string;
		options: string[];
		correctOption: number;
	}[];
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
		.select(["id", "score"])
		.where("loId", "=", loId)
		.where("userId", "=", userId)
		.orderBy("gradedAt", "desc")
		.limit(1)
		.executeTakeFirst();
	if (latestEval && !latestEval.score) {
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
	const lessonResult = await openai.chat.completions.create({
		model: "gpt-4o-mini",
		messages: [
			{
				role: "system",
				content: `You are creating educational lesson content. You must respond with valid JSON in this exact format:
				{"lesson": "<detailed lesson content>"}
				
				Title: ${titleName}
				Chapter: ${chapterName}
				Learning Objective: ${loName} - ${loDescription}
				
				${scoreMessage}
				
				Create comprehensive lesson content that teaches this learning objective. Make it engaging and educational.`,
			},
		],
		temperature: 0.7,
		response_format: { type: "json_object" },
	});

	const lessonContent = lessonResult.choices[0]?.message?.content;
	if (!lessonContent) {
		notifyBugsnag("getQuestions: No lesson response from OpenAI");
		throw new Error("getQuestions: No lesson response from OpenAI");
	}

	let lessonParsed: LessonResponse;
	try {
		lessonParsed = JSON.parse(lessonContent) as LessonResponse;
	} catch (error) {
		notifyBugsnag("getQuestions: Invalid JSON response from OpenAI", error);
		throw new Error("getQuestions: Invalid JSON response from OpenAI");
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
	const questionsResult = await openai.chat.completions.create({
		model: "gpt-4o-mini",
		messages: [
			{
				role: "system",
				content: `You are creating multiple choice questions for assessment. You must respond with valid JSON in this exact format:
				{"multipleChoiceQuestions": [{"text": "<question>", "options": ["<option1>", "<option2>", "<option3>", "<option4>"], "correctOption": <0-3>}]}
				
				Title: ${titleName}
				Chapter: ${chapterName}
				Learning Objective: ${loName} - ${loDescription}
				
				Lesson Content: ${lessonParsed.lesson}
				
				${exampleQuestions}
				
				Create 3-5 multiple choice questions that test understanding of this learning objective. Each question should have 4 options with one correct answer.`,
			},
		],
		temperature: 0.7,
		response_format: { type: "json_object" },
	});

	const questionsContent = questionsResult.choices[0]?.message?.content;
	if (!questionsContent) {
		notifyBugsnag("getQuestions: No questions response from OpenAI");
		throw new Error("getQuestions: No questions response from OpenAI");
	}

	let questionsParsed: QuestionsResponse;
	try {
		questionsParsed = JSON.parse(questionsContent) as QuestionsResponse;
	} catch (error) {
		notifyBugsnag("getQuestions: Invalid JSON response from OpenAI", error);
		throw new Error("getQuestions: Invalid JSON response from OpenAI");
	}

	if (!questionsParsed.multipleChoiceQuestions) {
		throw new Error("getQuestions: No questions in response");
	}

	const evalId = await db.transaction().execute(async (trx) => {
		const { id: evalId } = await trx
			.insertInto("evaluations")
			.values({ loId, userId, lesson: lessonParsed.lesson })
			.returning("id")
			.executeTakeFirstOrThrow();
		for (const question of questionsParsed.multipleChoiceQuestions) {
			await trx
				.insertInto("questions")
				.values({
					evalId,
					text: question.text,
					type: "multiple_choice",
					options: sql`(${JSON.stringify(question.options)})::jsonb`,
					correctOption: question.correctOption,
				})
				.returning("id")
				.executeTakeFirstOrThrow();
		}
		return evalId;
	});

	return db
		.selectFrom("questions")
		.where("evalId", "=", evalId)
		.orderBy("type", "asc")
		.select(["id", "text", "type", "options"])
		.execute();
}
