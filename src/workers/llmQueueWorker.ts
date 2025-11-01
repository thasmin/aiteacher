import { runMigrations } from "../../postgres/migrations";
import {
	log,
	logError,
	notifyBugsnag,
	startBugsnag,
} from "../../postgres/utils";
import db from "../lib/db/db";
import generateFlashcardsForUser from "../lib/openai/generateFlashcardsForUser";
import getAnswerFeedback from "../lib/openai/getAnswerFeedback";
import generateQuestions from "../lib/openai/getQuestion";
import operations from "../lib/openai/operations";
import { checkAllLearningObjectivesCompleted } from "../trpc/chapters";
import {
	createFlashcardsJob,
	type FeedbackJob,
	type FlashcardsJob,
	isEvaluationKnowledgeGapJob,
	isFeedbackJob,
	isFlashcardsJob,
	isLessonsJob,
	type LessonsJob,
	QueueJobSchema,
} from "./jobTypes";
import { getBoss } from "./pgBoss";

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

		// Note: Knowledge gap generation and completion marking now happens in submitAnswersForStreaming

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

					// TODO: create chapter review lesson
				}
			}
		} catch (error) {
			logError("Error queueing flashcard generation:", error);
			// Don't throw - this shouldn't block the main feedback flow
		}

		log("Completed all feedback processing for evalId", evalId);
	} catch (error) {
		logError(`Error processing feedback for evalId ${evalId}:`, error);
		notifyBugsnag(`Error processing feedback for evalId ${evalId}:`, error);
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
			const output: string[] = [
				`The student was asked a ${qd.type.replace("_", " ")} question "${qd.questionText}" and`,
			];
			if (qd.type === "multiple_choice")
				output.push(
					qd.isCorrect ? "answered correctly" : "answered incorrectly",
				);
			else if (qd.type === "short_answer")
				output.push(`gave the answer "${qd.answerText}"`);
			return output.join(" ");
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
		if (isEvaluationKnowledgeGapJob(parsedJob.data)) {
			return await handleEvaluationKnowledgeGapJob(parsedJob.data);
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
