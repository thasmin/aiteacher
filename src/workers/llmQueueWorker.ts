import { runMigrations } from "../../postgres/migrations";
import { log, logError, notifyBugsnag, startBugsnag } from "../../postgres/utils";
import db from "../lib/db/db";
import { toError } from "../lib/errors";
import generateFlashcardsForAlu from "../lib/openai/generateFlashcardsForAlu";
import operations from "../lib/openai/operations";
import { publishAluFeedbackUpdate } from "../lib/redis";
import {
	type AluFeedbackJob,
	type AluFlashcardsJob,
	isAluFeedbackJob,
	isAluFlashcardsJob,
	QueueJobSchema,
} from "./jobTypes";
import { getBoss } from "./pgBoss";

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
