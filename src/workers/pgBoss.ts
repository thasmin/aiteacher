import Bugsnag from "@bugsnag/js";
import PgBoss from "pg-boss";
import { log, logError } from "../../postgres/utils";
import db from "../lib/db/db";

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

export const queueLessonsJob = async (loId: number, userId: string) => {
	const boss = await getBoss();
	log(`queueing lesson generation for loId ${loId} user ${userId}`);
	await boss.send({
		name: "llm-queue",
		data: { query: "lessons", loId, userId, timestamp: Date.now() },
	});
};

export const findActiveLessonsJob = async (loId: number, userId: string) => {
	const jobs = await db
		.selectFrom("pgboss.job as j")
		.select(["id", "data", "state"])
		.where("j.name", "=", "llm-queue")
		.where("j.state", "in", ["active", "created", "retry"])
		.execute();
	const existingJob = jobs.find(
		(j) =>
			j.data &&
			j.data.query === "lessons" &&
			j.data.loId === loId &&
			j.data.userId === userId,
	);
	if (!existingJob) return null;
	return existingJob.state;
};
