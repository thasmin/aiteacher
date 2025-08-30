import Bugsnag from "@bugsnag/js";
import PgBoss from "pg-boss";
import { log, logError } from "../../postgres/utils";
import db from "../lib/db/db";
import type { JobSchema, QueueJob } from "./jobTypes";

const connectionString = process.env.POSTGRES_URL;
if (!connectionString) {
	throw new Error("POSTGRES_URL environment variable is required for pg-boss");
}

export const getBoss = async (): Promise<PgBoss> => {
	const boss = new PgBoss({ connectionString });
	boss.on("error", (error) => {
		logError("PgBoss error:", error);
		Bugsnag.notify(error);
	});
	await boss.start();
	return boss;
};

const queueJob = (args: Omit<JobSchema, "timestamp">) => {
	log(`queueing ${args.query} job with data ${JSON.stringify(args.data)}`);
	return getBoss().then((boss) =>
		boss.send({ name: "llm-queue", data: { ...args, timestamp: Date.now() } }),
	);
};

export const queueLessonsJob = async (loId: number, userId: string) =>
	queueJob({ query: "lessons", data: { loId, userId } });

export const queueFlashcardsJob = async (
	chapterId: number,
	titleId: number,
	userId: string,
) => queueJob({ query: "flashcards", data: { chapterId, titleId, userId } });

export const queueFeedbackJob = async (
	evalId: number,
	answerIds: number[],
	userId: string,
) => queueJob({ query: "feedback", data: { evalId, answerIds, userId } });

const findActiveJob = async (args: Omit<JobSchema, "timestamp">) => {
	const jobs = await db
		.selectFrom("pgboss.job as j")
		.select(["id", "data", "state"])
		.where("j.name", "=", "llm-queue")
		.where("j.state", "in", ["active", "created", "retry"])
		.execute();
	const existingJob = jobs.find((j) => {
		if (!j.data) return false;
		const jobData = j.data as unknown as QueueJob;
		if (jobData.query !== args.query) return false;

		// Deep comparison of data objects
		return Object.entries(args.data).every(([k, v]) => {
			const jobValue = jobData.data[k];
			// Handle array comparison for answerIds
			if (Array.isArray(v) && Array.isArray(jobValue)) {
				return (
					v.length === jobValue.length &&
					v.every((item, index) => item === jobValue[index])
				);
			}
			return jobValue === v;
		});
	});
	if (!existingJob) return null;
	return existingJob.state;
};

export const findActiveLessonsJob = async (loId: number, userId: string) => {
	return findActiveJob({ query: "lessons", data: { loId, userId } });
};

export const findActiveFlashcardsJob = async (
	chapterId: number,
	titleId: number,
	userId: string,
) => {
	return findActiveJob({
		query: "flashcards",
		data: { chapterId, titleId, userId },
	});
};

export const findActiveFeedbackJob = async (
	evalId: number,
	answerIds: number[],
	userId: string,
) => {
	return findActiveJob({
		query: "feedback",
		data: { evalId, answerIds, userId },
	});
};
