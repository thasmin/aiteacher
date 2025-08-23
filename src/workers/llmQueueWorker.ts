import z from "zod";
import { log, logError, notifyBugsnag } from "../../postgres/utils";
import db from "../lib/db/db";
import completeEvaluation from "../lib/openai/createEvaluation";
import getAnswerFeedback from "../lib/openai/getAnswerFeedback";
import generateQuestions from "../lib/openai/getQuestion";
import {
	checkAllLearningObjectivesCompleted,
	generateFlashcardsForUser,
} from "../trpc/chapters";
import { getBoss } from "./pgBoss";

async function queryLessons(job: unknown) {
	const jobData = z
		.object({
			data: z.object({
				loId: z.number(),
				userId: z.string(),
				timestamp: z.number(),
			}),
		})
		.parse(job);
	const { loId, userId, timestamp } = jobData.data;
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
}

export async function queryFlashcards(job: unknown) {
	const jobData = z
		.object({
			data: z.object({
				chapterId: z.number(),
				titleId: z.number(),
				userId: z.string(),
				timestamp: z.number(),
			}),
		})
		.parse(job);
	const { chapterId, titleId, userId, timestamp } = jobData.data;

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
}

export async function queryFeedback(job: unknown) {
	const jobData = z
		.object({
			data: z.object({
				evalId: z.number(),
				answerIds: z.array(z.number()),
				userId: z.string(),
				timestamp: z.number(),
			}),
		})
		.parse(job);
	const { evalId, answerIds, userId } = jobData.data;

	log("Processing feedback for evalId", evalId, "userId", userId);

	try {
		await Promise.all(answerIds.map((id) => getAnswerFeedback(id)));
		log("Completed feedback processing for", answerIds.length, "answers");

		await completeEvaluation({ userId }, evalId);
		log("Completed evaluation for evalId", evalId);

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
					await boss.send({
						name: "llm-queue",
						data: {
							query: "flashcards",
							chapterId: evaluation.chapterId,
							titleId: evaluation.titleId,
							userId: userId,
							timestamp: Date.now(),
						},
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

		// Queue lesson generation for re-study
		try {
			const loId = await db
				.selectFrom("evaluations as e")
				.select(["e.loId"])
				.where("e.id", "=", evalId)
				.executeTakeFirst()
				.then((r) => r?.loId);

			if (loId) {
				const boss = await getBoss();
				await boss.send({
					name: "llm-queue",
					data: {
						query: "lessons",
						loId,
						userId: userId,
						timestamp: Date.now(),
					},
				});
				log("Queued lesson generation for loId", loId);
			}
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
}

export async function handleJob(job: unknown): Promise<unknown> {
	try {
		const queryData = z
			.object({
				data: z.object({
					query: z.enum(["lessons", "flashcards", "feedback"]),
				}),
			})
			.parse(job);
		const query = queryData.data.query;
		if (query === "lessons") return await queryLessons(job);
		if (query === "flashcards") return await queryFlashcards(job);
		if (query === "feedback") return await queryFeedback(job);
		logError("Unknown query type:", query);
		throw new Error(`Unknown query type: ${query}`);
	} catch (error) {
		logError("Error with job query:", error);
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
	const boss = await getBoss();
	await boss.createQueue("llm-queue");
	const workers = Array.from({ length: 5 }, (_, i) =>
		boss.work("llm-queue", async (jobs) => {
			log(
				`Worker ${i + 1} processing job:`,
				jobs.map((j) => j.id),
			);
			return Promise.allSettled(jobs.map(handleJob));
		}),
	);
	log("LLM Queue Worker started successfully.");
	const result = await Promise.all(workers);
	log("All workers are settled.", result);
	while (true) await new Promise((resolve) => setTimeout(resolve, 10000));
}

if (import.meta.main) {
	try {
		await startWorker();
		process.exit(0);
	} catch (error) {
		logError("Fatal error:", error);
		process.exit(1);
	}
}
