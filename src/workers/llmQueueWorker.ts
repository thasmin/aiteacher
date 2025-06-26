import z from "zod";
import { log, logError } from "../../postgres/utils";
import db from "../lib/db/db";
import { generateQuestions } from "../lib/openai/getQuestion";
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

async function handleJob(job: unknown): Promise<unknown> {
	try {
		const queryData = z
			.object({ data: z.object({ query: z.enum(["lessons"]) }) })
			.parse(job);
		const query = queryData.data.query;
		if (query === "lessons") return await queryLessons(job);
		logError("Unknown query type:", query);
		throw new Error(`Unknown query type: ${query}`);
	} catch (error) {
		logError("Error with lessons query:", error);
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

try {
	await startWorker();
	process.exit(0);
} catch (error) {
	logError("Fatal error:", error);
	process.exit(1);
}
