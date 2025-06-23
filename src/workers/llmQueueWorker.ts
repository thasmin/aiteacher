import z from "zod";
import { log, logError } from "../../postgres/utils";
import { generateQuestions } from "../lib/openai/getQuestion";
import { getBoss } from "./pgBoss";

async function queryLessons(job: unknown) {
	const jobData = z
		.object({ data: z.object({ loId: z.number(), userId: z.string() }) })
		.parse(job);
	const { loId, userId } = jobData.data;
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
	while (true) await new Promise((resolve) => setTimeout(resolve, 10000));
}

try {
	await startWorker();
	process.exit(0);
} catch (error) {
	logError("Fatal error:", error);
	process.exit(1);
}
