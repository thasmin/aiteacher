import { runMigrations } from "../../postgres/migrations";
import {
	log,
	logError,
	notifyBugsnag,
	startBugsnag,
} from "../../postgres/utils";
import db from "../lib/db/db";
import calculateScore from "../lib/openai/calculateScore";
import generateFlashcardsForUser from "../lib/openai/generateFlashcardsForUser";
import generatePersonalizedLesson from "../lib/openai/generatePersonalizedLesson";
import getAnswerFeedback from "../lib/openai/getAnswerFeedback";
import generateQuestions from "../lib/openai/getQuestion";
import { checkAllLearningObjectivesCompleted } from "../trpc/chapters";
import {
	createFlashcardsJob,
	type EvaluationLessonJob,
	type FeedbackJob,
	type FlashcardsJob,
	isEvaluationLessonJob,
	isFeedbackJob,
	isFlashcardsJob,
	isLessonsJob,
	type LessonsJob,
	QueueJobSchema,
} from "./jobTypes";
import { getBoss, queueEvaluationLessonJob } from "./pgBoss";

const queryLessons = async (job: LessonsJob) => {
	const { loId, userId } = job;
	const { timestamp } = job;
	const newerEvals = await db
		.selectFrom("evaluations")
		.where("loId", "=", loId)
		.where("userId", "=", userId)
		.where("createdAt", ">", new Date(timestamp))
		.select("id")
		.execute();
	if (newerEvals.length > 0) {
		log(
			"Skipping question generation for loId",
			loId,
			"userId",
			userId,
			"due to newer evaluations",
		);
		return;
	}
	log("retrieving questions for loId", loId, "userId", userId);
	await generateQuestions(loId, userId);
	log("retrieved questions for loId", loId, "userId", userId);
};

const queryFlashcards = async (job: FlashcardsJob) => {
	const { chapterId, titleId, userId } = job;
	const { timestamp } = job;

	const newerEvals = await db
		.selectFrom("evaluations as e")
		.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
		.where("lo.chapterId", "=", chapterId)
		.where("e.userId", "=", userId)
		.where("e.gradedAt", ">", new Date(timestamp))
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

const queryEvaluationLesson = async (job: EvaluationLessonJob) => {
	const { evalId, userId } = job;
	const { timestamp } = job;

	// Check if there's a newer evaluation for the same LO
	const currentEval = await db
		.selectFrom("evaluations")
		.where("id", "=", evalId)
		.select(["loId"])
		.executeTakeFirst();

	if (!currentEval) {
		log("Skipping lesson generation - evaluation not found:", evalId);
		return;
	}

	const newerEvals = await db
		.selectFrom("evaluations")
		.where("loId", "=", currentEval.loId)
		.where("userId", "=", userId)
		.where("createdAt", ">", new Date(timestamp))
		.select("id")
		.execute();

	if (newerEvals.length > 0) {
		log(
			"Skipping lesson generation for evalId",
			evalId,
			"userId",
			userId,
			"due to newer evaluations",
		);
		return;
	}

	log("Generating personalized lesson for evalId", evalId, "userId", userId);
	await generatePersonalizedLesson({ userId }, evalId);
	log("Generated personalized lesson for evalId", evalId, "userId", userId);
};

const queryFeedback = async (job: FeedbackJob) => {
	const { evalId, answerIds, userId } = job;

	log("Processing feedback for evalId", evalId, "userId", userId);

	try {
		// Step 1: Get answer feedback (parallel)
		await Promise.all(answerIds.map((id) => getAnswerFeedback(id)));
		log("Completed answer feedback for", answerIds.length, "answers");

		// Step 2: Calculate score quickly (fast path)
		await calculateScore({ userId }, evalId);
		log("Calculated score for evalId", evalId);

		// Step 3: Queue flashcards if chapter is complete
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
				}
			}
		} catch (error) {
			logError("Error queueing flashcard generation:", error);
			// Don't throw - this shouldn't block the main feedback flow
		}

		// Step 4: Queue personalized lesson generation (slow path, in background)
		try {
			await queueEvaluationLessonJob(evalId, userId);
			log("Queued personalized lesson generation for evalId", evalId);
		} catch (error) {
			logError("Error queueing lesson generation:", error);
			// Don't throw - this shouldn't block the main feedback flow
		}

		log("Completed all feedback processing for evalId", evalId);
	} catch (error) {
		logError(`Error processing feedback for evalId ${evalId}:`, error);
		notifyBugsnag(`Error processing feedback for evalId ${evalId}:`, error);
		throw error;
	}
};

export async function handleJob(job: unknown): Promise<void> {
	try {
		// Parse and validate the job data using our schema
		const parsedJob = QueueJobSchema.parse(job);

		// Use type guards for type-safe handling
		if (isLessonsJob(parsedJob.data)) {
			return await queryLessons(parsedJob.data);
		}
		if (isFlashcardsJob(parsedJob.data)) {
			return await queryFlashcards(parsedJob.data);
		}
		if (isFeedbackJob(parsedJob.data)) {
			return await queryFeedback(parsedJob.data);
		}
		if (isEvaluationLessonJob(parsedJob.data)) {
			return await queryEvaluationLesson(parsedJob.data);
		}
	} catch (error) {
		logError("Error with job query:", error);
		notifyBugsnag(`Error with job query: ${JSON.stringify(job)}`, error);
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
		notifyBugsnag("Migrations failed, worker cannot start:", error);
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
		logError("Fatal error:", error);
		process.exit(1);
	}
}
