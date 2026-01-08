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
import generateFlashcardsForAlu from "../lib/openai/generateFlashcardsForAlu";
import generateFlashcardsForUser from "../lib/openai/generateFlashcardsForUser";
import getAnswerFeedback from "../lib/openai/getAnswerFeedback";
import operations from "../lib/openai/operations";
import { publishAluFeedbackUpdate } from "../lib/redis";
import { checkAllLearningObjectivesCompleted } from "../trpc/chapters";
import {
	type AluFeedbackJob,
	type AluFlashcardsJob,
	type ChapterReviewJob,
	createChapterReviewJob,
	createFlashcardsJob,
	type FeedbackJob,
	type FlashcardsJob,
	isAluFeedbackJob,
	isAluFlashcardsJob,
	isChapterReviewJob,
	isEvaluationKnowledgeGapJob,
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

const handleAluFeedbackJob = async (job: AluFeedbackJob) => {
	const { answerId, userId } = job;

	log("Processing ALU feedback for answerId", answerId, "userId", userId);

	try {
		// Get the answer with related question and ALU context
		const answerContext = await db
			.selectFrom("aluAnswers as aa")
			.innerJoin("aluQuestions as aq", "aa.questionId", "aq.id")
			.innerJoin("alus as a", "aq.aluId", "a.id")
			.innerJoin("zones as z", "a.zoneId", "z.id")
			.innerJoin("titles as t", "z.titleId", "t.id")
			.select([
				"aa.id as answerId",
				"aa.sessionId",
				"aa.questionId",
				"aa.selectedOption",
				"aa.isCorrect",
				"aa.confidence",
				"aq.text as questionText",
				"aq.options",
				"aq.correctOption",
				"a.name as aluName",
				"a.scenario",
				"z.name as zoneName",
				"t.name as titleName",
			])
			.where("aa.id", "=", answerId)
			.executeTakeFirst();

		if (!answerContext) {
			log("Answer not found for answerId", answerId);
			return;
		}

		// Only generate feedback for incorrect answers
		if (answerContext.isCorrect) {
			await db
				.updateTable("aluAnswers")
				.set({ isComplete: true })
				.where("id", "=", answerId)
				.execute();
			log("Skipping feedback for correct answer", answerId);
			return;
		}

		// Format options for display
		const optionsArray = answerContext.options as string[];
		const formattedOptions = optionsArray
			.map((opt, i) => `${i + 1}. ${opt}`)
			.join("\n");
		const answerText = optionsArray[answerContext.selectedOption] ?? "Unknown";
		const correctAnswer =
			optionsArray[answerContext.correctOption] ?? "Unknown";

		// Generate feedback using LLM with streaming
		const parameters = {
			titleName: answerContext.titleName,
			scenario: answerContext.scenario ?? "",
			questionText: answerContext.questionText,
			options: formattedOptions,
			answerText,
			correctAnswer,
		};

		let streamedFeedback = "";

		await operations.stream.aluFeedback(parameters, {
			onDelta: (delta) => {
				streamedFeedback += delta;
				publishAluFeedbackUpdate({
					answerId,
					sessionId: answerContext.sessionId,
					userId,
					questionId: answerContext.questionId,
					feedback: streamedFeedback,
					isComplete: false,
				});
			},
			onComplete: (fullText) => {
				db.updateTable("aluAnswers")
					.set({
						feedback: fullText,
						isComplete: true,
					})
					.where("id", "=", answerId)
					.execute()
					.then(() => {
						publishAluFeedbackUpdate({
							answerId,
							sessionId: answerContext.sessionId,
							userId,
							questionId: answerContext.questionId,
							feedback: fullText,
							isComplete: true,
						});
					})
					.catch((e) =>
						notifyBugsnag(
							`alu-feedback onComplete error for answerId ${answerId}:`,
							toError(e),
						),
					);
			},
			onError: (error) => {
				notifyBugsnag(`alu-feedback error for answerId ${answerId}:`, error);
			},
		});

		log("Completed ALU feedback for answerId", answerId);
	} catch (error) {
		notifyBugsnag(
			`Error processing ALU feedback for answerId ${answerId}:`,
			toError(error),
		);
		throw error;
	}
};

const handleAluFlashcardsJob = async (job: AluFlashcardsJob) => {
	const { aluId, userId, timestamp } = job;

	log("Processing ALU flashcards for aluId", aluId, "userId", userId);

	try {
		// Check for newer completed sessions to skip stale jobs
		const newerSessions = await db
			.selectFrom("aluSessions as s")
			.where("s.aluId", "=", aluId)
			.where("s.userId", "=", userId)
			.where("s.completedAt", ">", new Date(timestamp))
			.select("s.id")
			.execute();

		if (newerSessions.length > 0) {
			log(
				"Skipping ALU flashcard generation for aluId",
				aluId,
				"userId",
				userId,
				"due to newer sessions",
			);
			return;
		}

		await generateFlashcardsForAlu(aluId, userId);
		log("Generated ALU flashcards for aluId", aluId, "userId", userId);
	} catch (error) {
		notifyBugsnag(
			`Error processing ALU flashcards for aluId ${aluId}:`,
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
		if (isAluFeedbackJob(parsedJob.data)) {
			return await handleAluFeedbackJob(parsedJob.data);
		}
		if (isAluFlashcardsJob(parsedJob.data)) {
			return await handleAluFlashcardsJob(parsedJob.data);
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
