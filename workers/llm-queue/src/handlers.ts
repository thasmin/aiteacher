import { sql, type Kysely } from "kysely";
import OpenAI from "openai";
import {
	makeParseableTextFormat,
	type AutoParseableTextFormat,
} from "openai/lib/parser.mjs";
import type { ResponseFormatTextJSONSchemaConfig } from "openai/resources/responses/responses.mjs";
import * as z from "zod/v4";
import type { DB } from "../../../src/lib/db/types";
import type {
	ChapterReviewJob,
	EvaluationKnowledgeGapJob,
	FeedbackJob,
	FlashcardsJob,
} from "../../../src/workers/jobTypes";
import type { Env } from "./index";

// Helper to create OpenAI client with env
function createOpenAI(env: Env) {
	return new OpenAI({ apiKey: env.OPENAI_API_KEY });
}

// Zod text format helper for OpenAI structured outputs
function zodTextFormat<ZodInput extends z.ZodType>(
	zodObject: ZodInput,
	name: string,
	props?: Omit<
		ResponseFormatTextJSONSchemaConfig,
		"schema" | "type" | "strict" | "name"
	>,
): AutoParseableTextFormat<z.infer<ZodInput>> {
	return makeParseableTextFormat(
		{
			type: "json_schema",
			...props,
			name,
			strict: true,
			schema: z.toJSONSchema(zodObject, { target: "draft-7" }),
		},
		(content) => zodObject.parse(JSON.parse(content)),
	);
}

// Check if all learning objectives in a chapter are completed
async function checkAllLearningObjectivesCompleted(
	db: Kysely<DB>,
	chapterId: number,
	userId: string,
): Promise<boolean> {
	const learningObjectives = await db
		.selectFrom("learningObjectives as lo")
		.leftJoin("evaluations as e", (join) =>
			join
				.onRef("e.loId", "=", "lo.id")
				.on("e.userId", "=", userId)
				.on("e.completedAt", "is not", null),
		)
		.where("lo.chapterId", "=", chapterId)
		.select(["lo.id", "e.completedAt"])
		.execute();

	return (
		learningObjectives.length > 0 &&
		learningObjectives.every((lo) => lo.completedAt !== null)
	);
}

// Flashcards handler
export async function handleFlashcards(
	job: FlashcardsJob,
	db: Kysely<DB>,
	env: Env,
): Promise<void> {
	const { chapterId, titleId, userId, timestamp } = job;

	// Check for newer evaluations to skip stale jobs
	const newerEvals = await db
		.selectFrom("evaluations as e")
		.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
		.where("lo.chapterId", "=", chapterId)
		.where("e.userId", "=", userId)
		.where("e.completedAt", ">", new Date(timestamp))
		.select("e.id")
		.execute();

	if (newerEvals.length > 0) {
		console.log(
			`Skipping flashcard generation for chapterId ${chapterId} due to newer evaluations`,
		);
		return;
	}

	console.log(`Generating flashcards for chapterId ${chapterId}`);

	// Get wrong answers
	const wrongAnswers = await db
		.selectFrom("evaluations as e")
		.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
		.innerJoin("questions as q", "q.evalId", "e.id")
		.innerJoin("answers as a", "a.questionId", "q.id")
		.where("lo.chapterId", "=", chapterId)
		.where("e.userId", "=", userId)
		.where("a.isCorrect", "=", false)
		.select([
			"q.text",
			"q.type",
			"q.options",
			"q.correctOption",
			"a.selectedOption",
		])
		.execute();

	if (wrongAnswers.length === 0) {
		console.log("No wrong answers found, skipping flashcard generation");
		return;
	}

	const [chapter, title] = await Promise.all([
		db
			.selectFrom("chapters as c")
			.select(["c.name", "c.description"])
			.where("c.id", "=", chapterId)
			.executeTakeFirst(),
		db
			.selectFrom("titles as t")
			.select(["t.name"])
			.where("t.id", "=", titleId)
			.executeTakeFirst(),
	]);

	if (!title || !chapter) {
		throw new Error("Title or chapter not found");
	}

	const wrongAnswerDescription = wrongAnswers
		.filter((wa) => wa.type === "multiple_choice")
		.map((wa) => {
			return `Question: ${wa.text}
Correct Option: ${wa.options?.[wa.correctOption ?? 0]}
Their Answer: ${wa.options?.[wa.selectedOption ?? 0]}`;
		})
		.join("\n\n");

	const openai = createOpenAI(env);
	const responseSchema = z.object({
		flashcards: z.array(
			z.object({
				front: z.string(),
				back: z.string(),
				justification: z.string(),
			}),
		),
	});

	const result = await openai.responses.parse({
		model: "gpt-5-mini",
		input: `
You are preparing a student to take an exam on ${title.name}. You are an expert in this field.
We are focusing on the chapter called ${chapter.name} which is described as ${chapter.description}.
They have already completed their study of this chapter to their satisfaction, but they would like to review the material to make sure they have not forgotten anything.
There already are flashcards for all of the material in the chapter, but we would like to add some flashcards to reinforce the concepts that the student had trouble learning.
For each flashcard, please add a brief justification about why this flashcard was included. This justification should be directed at the student.
Each side of the flashcard and the justification can only have markdown formatted text. Do not make the entirety of the text bold.
Here are the questions they had trouble with:
${wrongAnswerDescription}
`,
		text: { format: zodTextFormat(responseSchema, "personalized-flashcards") },
	});

	const parsed = responseSchema.parse(result.output_parsed);

	// Delete existing flashcards and insert new ones
	await db
		.deleteFrom("flashcards")
		.where("chapterId", "=", chapterId)
		.where("userId", "=", userId)
		.execute();

	await Promise.all(
		parsed.flashcards.map((flashcard) =>
			db
				.insertInto("flashcards")
				.values({
					chapterId,
					userId,
					front: flashcard.front,
					back: flashcard.back,
					justification: flashcard.justification,
				})
				.execute(),
		),
	);

	console.log(`Generated ${parsed.flashcards.length} flashcards`);
}

// Feedback handler
export async function handleFeedback(
	job: FeedbackJob,
	db: Kysely<DB>,
	env: Env,
): Promise<void> {
	const { evalId, answerIds, userId } = job;

	console.log(`Processing feedback for evalId ${evalId}`);

	// Get answer feedback for each answer
	const openai = createOpenAI(env);

	for (const answerId of answerIds) {
		const data = await db
			.selectFrom("answers as a")
			.innerJoin("questions as q", "a.questionId", "q.id")
			.innerJoin("evaluations as e", "q.evalId", "e.id")
			.leftJoin("learningObjectives as lo", "e.loId", "lo.id")
			.innerJoin("chapters as c", "e.chapterId", "c.id")
			.innerJoin("titles as t", "c.titleId", "t.id")
			.select([
				"a.id as answerId",
				"a.selectedOption",
				"a.isCorrect",
				"q.text as questionText",
				"q.type as questionType",
				"q.options",
				"lo.name as loName",
				"lo.description as loDescription",
				"c.name as chapterName",
				"t.name as titleName",
			])
			.where("a.id", "=", answerId)
			.executeTakeFirst();

		if (!data) continue;

		// Only generate feedback for incorrect answers
		if (data.isCorrect === false && data.questionType === "multiple_choice") {
			const stream = await openai.chat.completions.create({
				model: "gpt-4o-mini",
				stream: true,
				messages: [
					{
						role: "user",
						content: `A student is preparing for a certification test on ${data.titleName}.
They are studying a chapter titled ${data.chapterName}.
${data.loName ? `Your student is trying to learn the learning objective "${data.loName}". which is defined as "${data.loDescription}".` : "Your student is reviewing topics that they previously answered a question incorrectly on."}
They were asked the question "${data.questionText}"
The options were: ${data.options?.join("\n")}
They answered "${data.options?.[data.selectedOption ?? 0]}"
In twenty words or less, explain why their answer is correct or incorrect. Do not address the student or say that the answer is correct or incorrect, just explain why.`,
					},
				],
			});

			// Stream feedback to database
			let feedback = "";
			let lastUpdate = 0;
			const UPDATE_INTERVAL = 100; // Update DB every 100ms

			for await (const chunk of stream) {
				const delta = chunk.choices[0]?.delta?.content ?? "";
				feedback += delta;

				// Throttle database updates
				const now = Date.now();
				if (now - lastUpdate > UPDATE_INTERVAL) {
					await db
						.updateTable("answers")
						.set({ feedback })
						.where("id", "=", answerId)
						.execute();
					lastUpdate = now;
				}
			}

			// Final update with isComplete
			await db
				.updateTable("answers")
				.set({ feedback, isComplete: true })
				.where("id", "=", answerId)
				.execute();
		} else {
			await db
				.updateTable("answers")
				.set({ isComplete: true })
				.where("id", "=", answerId)
				.execute();
		}
	}

	// Check if chapter is complete and queue flashcards
	const evaluation = await db
		.selectFrom("evaluations as e")
		.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
		.innerJoin("chapters as c", "lo.chapterId", "c.id")
		.select(["lo.chapterId", "c.titleId"])
		.where("e.id", "=", evalId)
		.executeTakeFirst();

	if (evaluation) {
		const allCompleted = await checkAllLearningObjectivesCompleted(
			db,
			evaluation.chapterId,
			userId,
		);

		if (allCompleted) {
			// Queue flashcards and chapter review jobs
			await env.LLM_QUEUE.send({
				query: "flashcards",
				chapterId: evaluation.chapterId,
				titleId: evaluation.titleId,
				userId: userId,
				timestamp: Date.now(),
			});
			console.log(
				`Queued flashcard generation for chapterId ${evaluation.chapterId}`,
			);

			await env.LLM_QUEUE.send({
				query: "chapterReview",
				chapterId: evaluation.chapterId,
				userId: userId,
				timestamp: Date.now(),
			});
			console.log(
				`Queued chapter review generation for chapterId ${evaluation.chapterId}`,
			);
		}
	}

	console.log(`Completed feedback processing for evalId ${evalId}`);
}

// Knowledge gap handler
export async function handleEvaluationKnowledgeGap(
	job: EvaluationKnowledgeGapJob,
	db: Kysely<DB>,
	env: Env,
): Promise<void> {
	const { evalId, userId } = job;

	console.log(`Processing knowledge gap for evalId ${evalId}`);

	const evalContext = await db
		.selectFrom("evaluations as e")
		.leftJoin("learningObjectives as lo", "e.loId", "lo.id")
		.innerJoin("chapters as c", "e.chapterId", "c.id")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.select([
			"t.name as titleName",
			"c.name as chapterName",
			"lo.name as loName",
			"lo.description as loDescription",
		])
		.where("e.id", "=", evalId)
		.where("e.userId", "=", userId)
		.executeTakeFirstOrThrow();

	const questionsWithAnswers = await db
		.selectFrom("questions as q")
		.innerJoin("answers as a", "q.id", "a.questionId")
		.select(["q.text as questionText", "q.type", "a.answerText", "a.isCorrect"])
		.where("q.evalId", "=", evalId)
		.execute();

	// Only generate knowledge gap if there are incorrect answers
	if (
		questionsWithAnswers.some(
			(q) => q.isCorrect === false || q.isCorrect === null,
		)
	) {
		const answerDescription = (qd: (typeof questionsWithAnswers)[0]) => {
			return `The student was asked a multiple choice question "${qd.questionText}" and ${qd.isCorrect ? "answered correctly" : "answered incorrectly"}`;
		};
		const answerDescriptions = questionsWithAnswers
			.map(answerDescription)
			.join("\n");

		const loDetails = evalContext.loName
			? `Your student is trying to learn the learning objective "${evalContext.loName}" which is defined as "${evalContext.loDescription}".`
			: "";

		const openai = createOpenAI(env);
		const responseSchema = z.object({ knowledgeGap: z.string() });

		const result = await openai.responses.parse({
			model: "gpt-5-mini",
			input: `
A student is preparing for a certification test on ${evalContext.titleName}.
They are studying a chapter titled ${evalContext.chapterName}.
${loDetails}
They were asked some questions to test their knowledge of the learning objective.
${answerDescriptions}
Create a one or two sentence summary of their knowledge gap based on the questions they got wrong.
This knowledge gap summary should be directed towards the student and identify specific areas they need to focus on.
If they got all questions correct, acknowledge their understanding.`,
			text: {
				format: zodTextFormat(responseSchema, "knowledge-gap-from-answers"),
			},
		});

		const parsed = responseSchema.parse(result.output_parsed);

		await db
			.updateTable("evaluations")
			.set({ knowledgeGap: parsed.knowledgeGap })
			.where("id", "=", evalId)
			.execute();
	}

	console.log(`Completed knowledge gap processing for evalId ${evalId}`);
}

// Chapter review handler
export async function handleChapterReview(
	job: ChapterReviewJob,
	db: Kysely<DB>,
	env: Env,
): Promise<void> {
	const { chapterId, userId, timestamp } = job;

	console.log(`Processing chapter review for chapterId ${chapterId}`);

	// Check for newer evaluations to skip stale jobs
	const newerEvals = await db
		.selectFrom("evaluations as e")
		.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
		.where("lo.chapterId", "=", chapterId)
		.where("e.userId", "=", userId)
		.where("e.completedAt", ">", new Date(timestamp))
		.select("e.id")
		.execute();

	if (newerEvals.length > 0) {
		console.log(
			`Skipping chapter review for chapterId ${chapterId} due to newer evaluations`,
		);
		return;
	}

	// Get chapter and title info
	const chapter = await db
		.selectFrom("chapters as c")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.select(["c.id", "c.name as chapterName", "t.name as titleName"])
		.where("c.id", "=", chapterId)
		.executeTakeFirstOrThrow();

	// Check for existing unfinished chapter review
	const unfinishedReviewId = await db
		.selectFrom("evaluations as e")
		.where("e.chapterId", "=", chapter.id)
		.where("e.loId", "is", null)
		.where("e.userId", "=", userId)
		.where("e.completedAt", "is", null)
		.select("id")
		.executeTakeFirst()
		.then((evl) => evl?.id);

	if (unfinishedReviewId) {
		console.log(
			`Unfinished chapter review already exists for chapterId ${chapterId}`,
		);
		return;
	}

	// Validate all learning objectives are completed
	const allCompleted = await checkAllLearningObjectivesCompleted(
		db,
		chapterId,
		userId,
	);

	if (!allCompleted) {
		console.log(
			`Not all learning objectives completed for chapterId ${chapterId}`,
		);
		return;
	}

	// Get completed LO evaluations with knowledge gaps
	const completedEvaluations = await db
		.selectFrom("evaluations as e")
		.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
		.select(["e.id as evalId", "lo.name as loName", "e.knowledgeGap"])
		.where("lo.chapterId", "=", chapter.id)
		.where("e.userId", "=", userId)
		.where("e.completedAt", "is not", null)
		.execute();

	if (completedEvaluations.length === 0) {
		console.log(
			`No completed learning objectives found for chapterId ${chapterId}`,
		);
		return;
	}

	const loKnowledgeGaps = completedEvaluations
		.map(
			(e) => `${e.loName}: ${e.knowledgeGap || "No specific gaps identified"}`,
		)
		.join("\n\n");

	// Get incorrect answers
	const incorrectAnswers = await db
		.selectFrom("questions as q")
		.innerJoin("answers as a", "q.id", "a.questionId")
		.select(["q.text as questionText", "q.type", "a.answerText", "a.isCorrect"])
		.where(
			"q.evalId",
			"in",
			completedEvaluations.map((e) => e.evalId),
		)
		.where("a.isCorrect", "=", false)
		.execute();

	const incorrectAnswersText = incorrectAnswers
		.map((a) => {
			if (a.type === "multiple_choice") {
				return `Question: ${a.questionText}\nStudent answered incorrectly`;
			}
			return `Question: ${a.questionText}\nStudent's answer: ${a.answerText}`;
		})
		.join("\n\n");

	console.log(`Generating chapter review content for chapterId ${chapterId}`);

	const openai = createOpenAI(env);
	const responseSchema = z.object({
		overallGap: z.string(),
		lesson: z.string(),
		multipleChoiceQuestions: z.array(
			z.object({
				text: z.string(),
				options: z.array(z.string()),
				correctOption: z.number().min(0),
			}),
		),
	});

	const result = await openai.responses.parse({
		model: "gpt-5-mini",
		input: `
A student is preparing for a certification test on ${chapter.titleName}.
They have completed all learning objectives in the chapter titled "${chapter.chapterName}".
However, they made some mistakes and need a custom review lesson.

Here are the learning objectives they studied and their knowledge gaps:
${loKnowledgeGaps}

And here are specific incorrect answers that need addressing:
${incorrectAnswersText || "No incorrect answers recorded"}

Create a comprehensive review lesson that addresses all of these knowledge gaps.
The lesson should be directed towards the student and begin with an overall summary of what they need to review.
Format the lesson in markdown. It must have proper headings and subheadings.
The lesson should be practical and focused on helping them master the areas where they struggled.

Then, create 8-10 multiple choice questions that specifically test the knowledge gaps identified above.
The questions should be different than the ones they answered incorrectly before.
The questions should be challenging and cover all the areas where the student struggled.
Each question should have 4 options where only one is correct.
The correct option should be indicated with a number that is a zero-based index.
The correct option should not always be in the same position.
Incorrect options should be plausible but clearly wrong to someone who has mastered the material.`,
		text: { format: zodTextFormat(responseSchema, "chapter-review-content") },
	});

	const reviewContent = responseSchema.parse(result.output_parsed);

	console.log(
		`Creating chapter review evaluation for chapterId ${chapterId}`,
	);

	// Create chapter review evaluation
	const reviewEvaluation = await db
		.insertInto("evaluations")
		.values({
			chapterId: chapter.id,
			loId: null,
			userId: userId,
			lesson: reviewContent.lesson,
			knowledgeGap: reviewContent.overallGap,
			completedAt: null,
		})
		.returning("id")
		.executeTakeFirstOrThrow();

	console.log(
		`Creating questions for chapter review evalId ${reviewEvaluation.id}`,
	);

	// Create questions
	await Promise.all(
		reviewContent.multipleChoiceQuestions.map((q, index) =>
			db
				.insertInto("questions")
				.values({
					evalId: reviewEvaluation.id,
					loId: null,
					text: q.text,
					type: "multiple_choice",
					options: sql`(${JSON.stringify(q.options)})::jsonb`,
					correctOption: q.correctOption,
					num: index + 1,
				})
				.execute(),
		),
	);

	console.log(
		`Completed chapter review generation for chapterId ${chapterId}`,
	);
}
