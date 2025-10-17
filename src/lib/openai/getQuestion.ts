import { sql } from "kysely";
import { notifyBugsnag } from "../../../postgres/utils";
import { trackAnalytics } from "../analytics";
import db from "../db/db";
import { searchSimilarQuestions } from "../db/practiceExamQuestions";
import operations from "./operations";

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
	const { titleName, chapterName, loName, loDescription, defaultLesson } =
		await db
			.selectFrom("learningObjectives as lo")
			.innerJoin("chapters as c", "lo.chapterId", "c.id")
			.innerJoin("titles as t", "c.titleId", "t.id")
			.where("lo.id", "=", loId)
			.select([
				"t.name as titleName",
				"c.name as chapterName",
				"lo.name as loName",
				"lo.description as loDescription",
				"lo.defaultLesson as defaultLesson",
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

	// If no evaluation exists, check for default questions and create evaluation from them
	if (!latestEval) {
		const defaultQuestions = await db
			.selectFrom("questions")
			.where("loId", "=", loId)
			.orderBy("type", "asc")
			.selectAll()
			.execute();
		if (defaultQuestions.length > 0 && defaultLesson) {
			// Create evaluation from default content
			const evalId = await db
				.insertInto("evaluations")
				.values({
					loId,
					userId,
					lesson: defaultLesson,
					knowledgeGap:
						"Review the lesson content and test your understanding with the questions below.",
					gradedAt: null,
				})
				.returning("id")
				.executeTakeFirstOrThrow();

			// Copy default questions to the new evaluation
			await Promise.all(
				defaultQuestions.map((q) =>
					db
						.insertInto("questions")
						.values({
							evalId: evalId.id,
							text: q.text,
							type: q.type,
							options: q.options,
							correctOption: q.correctOption,
						})
						.execute(),
				),
			);

			return db
				.selectFrom("questions")
				.where("evalId", "=", evalId.id)
				.orderBy("type", "asc")
				.select(["id", "text", "type", "options"])
				.execute();
		}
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
		// Check if there's a chapter assessment
		const assessment = await db
			.selectFrom("chapterAssessments as ca")
			.innerJoin("chapters as c", "ca.chapterId", "c.id")
			.innerJoin("learningObjectives as lo", "ca.chapterId", "lo.chapterId")
			.where("ca.userId", "=", userId)
			.where("lo.id", "=", loId)
			.select(["c.question", "ca.answer"])
			.executeTakeFirst();

		if (assessment) {
			scoreMessage = [
				"The student previously answered a question for the chapter that contains this learning objective.",
				`Question: ${assessment.question}`,
				`Answer: ${assessment.answer}`,
			].join("\n");
		} else {
			// No assessment - student is skipping directly to evaluation
			scoreMessage =
				"The student is starting this learning objective without a prior chapter assessment.";
		}
	}

	const titleInfo = await db
		.selectFrom("learningObjectives as lo")
		.innerJoin("chapters as c", "lo.chapterId", "c.id")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.where("lo.id", "=", loId)
		.select(["t.id as titleId"])
		.executeTakeFirstOrThrow();

	// Step 1: Generate lesson content first
	// Use default lesson if no chapter assessment exists, otherwise generate personalized lesson
	const useDefaultLesson =
		scoreMessage ===
		"The student is starting this learning objective without a prior chapter assessment.";

	let lessonParsed: { lesson: string; knowledgeGap: string } | undefined;
	if (useDefaultLesson && defaultLesson) {
		// Use default lesson for non-personalized flow
		lessonParsed = {
			lesson: defaultLesson,
			knowledgeGap:
				"Review the lesson content and test your understanding with the questions below.",
		};
	} else {
		// Generate personalized lesson based on assessment or previous performance
		lessonParsed = await operations.parse.lesson({
			titleName,
			chapterName,
			loName,
			loDescription,
			scoreMessage,
		});

		// Track personalized lesson generation
		const chapterInfo = await db
			.selectFrom("learningObjectives as lo")
			.innerJoin("chapters as c", "lo.chapterId", "c.id")
			.select(["c.id as chapterId", "c.titleId"])
			.where("lo.id", "=", loId)
			.executeTakeFirstOrThrow();

		await trackAnalytics("personalized_lesson_generated", userId, {
			loId,
			chapterId: chapterInfo.chapterId,
			titleId: chapterInfo.titleId,
		});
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
	const questionsParsed = await operations.parse.questions({
		titleName,
		chapterName,
		loName,
		loDescription,
		lesson: lessonParsed.lesson,
		exampleQuestions,
	});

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
