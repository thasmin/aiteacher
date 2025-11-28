import { sql } from "kysely";
import { runMigrations } from "../../postgres/migrations";
import {
	log,
	logError,
	notifyBugsnag,
	startBugsnag,
} from "../../postgres/utils";
import db from "../lib/db/db";
import { toError } from "../lib/errors";
import generateFlashcardsForUser from "../lib/openai/generateFlashcardsForUser";
import getAnswerFeedback from "../lib/openai/getAnswerFeedback";
import operations from "../lib/openai/operations";
import { checkAllLearningObjectivesCompleted } from "../trpc/chapters";
import {
	type ChapterReviewJob,
	createChapterReviewJob,
	createFlashcardsJob,
	type FeedbackJob,
	type FlashcardsJob,
	type ExplanationJob,
	isChapterReviewJob,
	isEvaluationKnowledgeGapJob,
	isExplanationJob,
	isFeedbackJob,
	isFlashcardsJob,
	QueueJobSchema,
} from "./jobTypes";
import { getBoss } from "./pgBoss";

const queryFlashcards = async (job: FlashcardsJob) => {
	const { chapterId, titleId, userId } = job;
	const { timestamp } = job;

	const newerEvals = await db
		.selectFrom("evaluations as e")
		.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
		.where("lo.chapterId", "=", chapterId)
		.where("e.userId", "=", userId)
		.where("e.completedAt", ">", new Date(timestamp))
		.select("e.id")
		.execute();
	if (newerEvals.length > 0) {
		log(
			"Skipping flashcard generation for chapterId",
			chapterId,
			"userId",
			userId,
			"due to newer evaluations",
		);
		return;
	}

	log("Generating flashcards for chapterId", chapterId, "userId", userId);
	await generateFlashcardsForUser(titleId, chapterId, userId);
	log("Generated flashcards for chapterId", chapterId, "userId", userId);
};

const queryFeedback = async (job: FeedbackJob) => {
	const { evalId, answerIds, userId } = job;

	log("Processing feedback for evalId", evalId, "userId", userId);

	try {
		// Step 1: Get answer feedback (parallel)
		await Promise.all(answerIds.map((id) => getAnswerFeedback(id)));
		log("Completed answer feedback for", answerIds.length, "answers");

		// Step 2: Queue flashcards if chapter is complete
		try {
			const evaluation = await db
				.selectFrom("evaluations as e")
				.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
				.innerJoin("chapters as c", "lo.chapterId", "c.id")
				.select(["lo.chapterId", "c.titleId"])
				.where("e.id", "=", evalId)
				.executeTakeFirst();

			if (evaluation) {
				const allCompleted = await checkAllLearningObjectivesCompleted(
					evaluation.chapterId,
					userId,
				);

				if (allCompleted) {
					const boss = await getBoss();
					const flashcardsJob = createFlashcardsJob({
						chapterId: evaluation.chapterId,
						titleId: evaluation.titleId,
						userId: userId,
					});
					await boss.send({
						name: "llm-queue",
						data: flashcardsJob,
					});
					log(
						"Queued flashcard generation for chapterId",
						evaluation.chapterId,
					);

					// Queue chapter review lesson generation
					const chapterReviewJob = createChapterReviewJob({
						chapterId: evaluation.chapterId,
						userId: userId,
					});
					await boss.send({
						name: "llm-queue",
						data: chapterReviewJob,
					});
					log(
						"Queued chapter review generation for chapterId",
						evaluation.chapterId,
					);
				}
			}
		} catch (error) {
			logError("Error queueing flashcard generation:", toError(error));
			// Don't throw - this shouldn't block the main feedback flow
		}

		log("Completed all feedback processing for evalId", evalId);
	} catch (error) {
		notifyBugsnag(
			`Error processing feedback for evalId ${evalId}:`,
			toError(error),
		);
		throw error;
	}
};

const handleEvaluationKnowledgeGapJob = async (job: {
	query: "evaluationKnowledgeGap";
	evalId: number;
	userId: string;
	timestamp: number;
}) => {
	const { evalId, userId } = job;

	log(
		"Processing evaluation knowledge gap for evalId",
		evalId,
		"userId",
		userId,
	);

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
		const knowledgeGapResult = await operations.parse.knowledgeGapFromAnswers({
			titleName: evalContext.titleName,
			chapterName: evalContext.chapterName,
			loDetails,
			answerDescriptions,
		});

		await db
			.updateTable("evaluations")
			.set({ knowledgeGap: knowledgeGapResult.knowledgeGap })
			.where("id", "=", evalId)
			.execute();
	}

	log("Completed knowledge gap processing for evalId", evalId);
};

const queryExplanation = async (job: ExplanationJob) => {
	const { answerId, userId } = job;

	log("Processing explanation for answerId", answerId, "userId", userId);

	try {
		// Get the answer details
		const answer = await db
			.selectFrom("answers as a")
			.innerJoin("questions as q", "a.questionId", "q.id")
			.innerJoin("evaluations as e", "q.evalId", "e.id")
			.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
			.innerJoin("chapters as c", "lo.chapterId", "c.id")
			.innerJoin("titles as t", "c.titleId", "t.id")
			.select([
				"a.id as answerId",
				"a.selectedOption",
				"a.isCorrect",
				"q.text as questionText",
				"q.options",
				"q.correctOption",
				"t.name as titleName",
				"c.name as chapterName",
				"lo.name as loName",
				"lo.description as loDescription",
			])
			.where("a.id", "=", answerId)
			.where("a.userId", "=", userId)
			.executeTakeFirst();

		if (!answer) {
			throw new Error(`Answer ${answerId} not found for user ${userId}`);
		}

		if (answer.isCorrect) {
			log(
				"Skipping explanation for correct answer",
				answerId,
			);
			return;
		}

		// Get answer feedback function
		const { publishExplanationUpdate } = await import("../lib/redis");

		const options = answer.options || [];
		const answerText = options[answer.selectedOption ?? 0] || "";
		const correctAnswer = options[answer.correctOption ?? 0] || "";

		const loDetails = `Your student is trying to learn the learning objective "${answer.loName}" which is defined as "${answer.loDescription}".`;

		let streamedExplanation = "";

		await operations.stream.detailedExplanation(
			{
				titleName: answer.titleName,
				chapterName: answer.chapterName,
				loDetails,
				questionText: answer.questionText,
				options: options.map((o, i) => `${i + 1}. ${o}`).join("\n"),
				answerText,
				correctAnswer,
			},
			{
				onDelta: (delta) => {
					streamedExplanation += delta;
					publishExplanationUpdate({
						answerId,
						userId,
						explanation: streamedExplanation,
						isComplete: false,
					});
				},
				onComplete: (fullText) => {
					db.updateTable("answers")
						.set({ explanation: fullText })
						.where("id", "=", answerId)
						.execute()
						.then(() => {
							publishExplanationUpdate({
								answerId,
								userId,
								explanation: fullText,
								isComplete: true,
							});
						});
				},
				onError: (error) => {
					notifyBugsnag(`get-explanation error for answerId ${answerId}`, error);
				},
			},
		);

		log("Completed explanation processing for answerId", answerId);
	} catch (error) {
		notifyBugsnag(
			`Error processing explanation for answerId ${answerId}:`,
			toError(error),
		);
		throw error;
	}
};

const queryChapterReview = async (job: ChapterReviewJob) => {
	const { chapterId, userId, timestamp } = job;

	log("Processing chapter review for chapterId", chapterId, "userId", userId);

	try {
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
			log(
				"Skipping chapter review for chapterId",
				chapterId,
				"userId",
				userId,
				"due to newer evaluations",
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

		// Check for existing unfinished chapter review evaluations
		const unfinishedReviewId = await db
			.selectFrom("evaluations as e")
			.where("e.chapterId", "=", chapter.id)
			.where("e.loId", "is", null) // chapter review
			.where("e.userId", "=", userId)
			.where("e.completedAt", "is", null) // not completed
			.select("id")
			.executeTakeFirst()
			.then((evl) => evl?.id);

		if (unfinishedReviewId) {
			log(
				"Unfinished chapter review already exists for chapterId",
				chapterId,
				"userId",
				userId,
				"evalId",
				unfinishedReviewId,
			);
			return;
		}

		// Validate that all learning objectives in the chapter are completed
		const allCompleted = await checkAllLearningObjectivesCompleted(
			chapterId,
			userId,
		);

		if (!allCompleted) {
			log(
				"Not all learning objectives completed for chapterId",
				chapterId,
				"userId",
				userId,
				"- skipping chapter review generation",
			);
			return;
		}

		// Get all completed LO evaluations with their knowledge gaps
		const completedEvaluations = await db
			.selectFrom("evaluations as e")
			.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
			.select(["e.id as evalId", "lo.name as loName", "e.knowledgeGap"])
			.where("lo.chapterId", "=", chapter.id)
			.where("e.userId", "=", userId)
			.where("e.completedAt", "is not", null)
			.execute();

		if (completedEvaluations.length === 0) {
			log(
				"No completed learning objectives found for chapterId",
				chapterId,
				"userId",
				userId,
			);
			return;
		}

		// Collect LO knowledge gaps
		const loKnowledgeGaps = completedEvaluations
			.map(
				(e) =>
					`${e.loName}: ${e.knowledgeGap || "No specific gaps identified"}`,
			)
			.join("\n\n");

		// Collect all incorrect answers from all evaluations
		const incorrectAnswers = await db
			.selectFrom("questions as q")
			.innerJoin("answers as a", "q.id", "a.questionId")
			.select([
				"q.text as questionText",
				"q.type",
				"a.answerText",
				"a.isCorrect",
			])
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

		log("Generating chapter review content for chapterId", chapterId);

		// Generate chapter review lesson and questions
		const reviewContent = await operations.parse.chapterReviewContent({
			titleName: chapter.titleName,
			chapterName: chapter.chapterName,
			loKnowledgeGaps,
			incorrectAnswers: incorrectAnswersText || "No incorrect answers recorded",
		});

		log("Creating chapter review evaluation for chapterId", chapterId);

		// Create chapter review evaluation (lo_id = NULL, chapter_id set)
		const reviewEvaluation = await db
			.insertInto("evaluations")
			.values({
				chapterId: chapter.id,
				loId: null, // NULL for chapter reviews
				userId: userId,
				lesson: reviewContent.lesson,
				knowledgeGap: reviewContent.overallGap,
				completedAt: null, // Not completed yet
			})
			.returning("id")
			.executeTakeFirstOrThrow();

		log("Creating questions for chapter review evalId", reviewEvaluation.id);

		// Create questions for the review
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

		log(
			"Completed chapter review generation for chapterId",
			chapterId,
			"evalId",
			reviewEvaluation.id,
		);
	} catch (error) {
		notifyBugsnag(
			`Error generating chapter review for chapterId ${chapterId}:`,
			toError(error),
		);
		throw error;
	}
};

export async function handleJob(job: unknown): Promise<void> {
	try {
		// Parse and validate the job data using our schema
		const parsedJob = QueueJobSchema.parse(job);

		// Use type guards for type-safe handling
		if (isFlashcardsJob(parsedJob.data)) {
			return await queryFlashcards(parsedJob.data);
		}
		if (isFeedbackJob(parsedJob.data)) {
			return await queryFeedback(parsedJob.data);
		}
		if (isEvaluationKnowledgeGapJob(parsedJob.data)) {
			return await handleEvaluationKnowledgeGapJob(parsedJob.data);
		}
		if (isChapterReviewJob(parsedJob.data)) {
			return await queryChapterReview(parsedJob.data);
		}
		if (isExplanationJob(parsedJob.data)) {
			return await queryExplanation(parsedJob.data);
		}
	} catch (error) {
		notifyBugsnag(
			`Error with job query: ${JSON.stringify(job)}`,
			toError(error),
		);
		throw error;
	}
}

async function startWorker() {
	process.on("SIGINT", () => {
		log("Worker shutting down gracefully...");
		process.exit(0);
	});
	process.on("SIGTERM", () => {
		log("Worker shutting down gracefully...");
		process.exit(0);
	});

	// Run migrations before starting worker
	try {
		await runMigrations();
	} catch (error) {
		notifyBugsnag("Migrations failed, worker cannot start:", toError(error));
		process.exit(1);
	}

	const boss = await getBoss();
	await boss.createQueue("llm-queue");
	const workers = Array.from({ length: 25 }, (_, i) =>
		boss.work("llm-queue", async (jobs) => {
			log(
				`Worker ${i + 1} processing job:`,
				jobs.map((j) => j.id),
			);
			return Promise.allSettled(jobs.map(handleJob));
		}),
	);
	log("LLM Queue Worker started successfully.");
	await Promise.all(workers);
	log("All workers are settled.");
	while (true) await new Promise((resolve) => setTimeout(resolve, 10000));
}

if (import.meta.main) {
	try {
		startBugsnag();
		await startWorker();
		process.exit(0);
	} catch (error) {
		logError("Fatal error:", toError(error));
		process.exit(1);
	}
}
