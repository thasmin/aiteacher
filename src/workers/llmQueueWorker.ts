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
	await boss.work("llm-queue", async ([job]: unknown[]) => {
		try {
			const queryData = z
				.object({ data: z.object({ query: z.enum(["lessons"]) }) })
				.parse(job);
			const query = queryData.data.query;
			if (query === "lessons") await queryLessons(job);
		} catch (error) {
			logError("Error retrieving questions:", error);
			throw error;
		}
		return true;
	});
	log("LLM Queue Worker started successfully.");
	while (true) await new Promise((resolve) => setTimeout(resolve, 10000));
}

try {
	await startWorker();
	process.exit(0);
} catch (error) {
	logError("Fatal error:", error);
	process.exit(1);
}
