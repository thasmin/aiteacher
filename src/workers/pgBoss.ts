import Bugsnag from "@bugsnag/js";
import { PgBoss } from "pg-boss";
import { logError } from "../../postgres/utils";
import db from "../lib/db/db";
import type { AluFeedbackJob, AluFlashcardsJob, QueueJob } from "./jobTypes";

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

export const findJob = async (id: string) => {
	return db
		.selectFrom("pgboss.job as j")
		.select(["id", "state"])
		.where("j.id", "=", id)
		.executeTakeFirst();
};

type JobQueryArgs =
	| Omit<AluFeedbackJob, "timestamp">
	| Omit<AluFlashcardsJob, "timestamp">;

const findActiveJob = async (args: JobQueryArgs) => {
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
		return Object.entries(args).every(([k, v]) => {
			const jobValue = jobData[k as keyof QueueJob];
			// Handle array comparison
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
	return { id: existingJob.id, state: existingJob.state };
};

export const findActiveAluFeedbackJob = async (
	answerId: number,
	userId: string,
) => {
	return findActiveJob({
		query: "aluFeedback",
		answerId,
		userId,
	});
};

export const findActiveAluFlashcardsJob = async (
	aluId: number,
	userId: string,
) => {
	return findActiveJob({
		query: "aluFlashcards",
		aluId,
		userId,
	});
};
