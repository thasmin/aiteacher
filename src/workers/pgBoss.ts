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

export const queueLessonsJob = async (loId: number, userId: string) => {
	log(`queueing lessons job with data ${JSON.stringify({ loId, userId })}`);
	return getBoss().then((boss) => {
		return boss.send({
			name: "llm-queue",
			data: { query: "lessons", loId, userId, timestamp: Date.now() },
		});
	});
};

export const queueFlashcardsJob = async (
	chapterId: number,
	titleId: number,
	userId: string,
) => {
	log(
		`queueing flashcards job with data ${JSON.stringify({ chapterId, titleId, userId })}`,
	);
	return getBoss().then((boss) => {
		return boss.send({
			name: "llm-queue",
			data: {
				query: "flashcards",
				chapterId,
				titleId,
				userId,
				timestamp: Date.now(),
			},
		});
	});
};

export const queueFeedbackJob = async (
	evalId: number,
	answerIds: number[],
	userId: string,
) => {
	log(
		`queueing feedback job with data ${JSON.stringify({ evalId, answerIds, userId })}`,
	);
	return getBoss().then((boss) => {
		return boss.send({
			name: "llm-queue",
			data: {
				query: "feedback",
				evalId,
				answerIds,
				userId,
				timestamp: Date.now(),
			},
		});
	});
};

export const queueEvaluationLessonJob = async (
	evalId: number,
	userId: string,
) => {
	log(
		`queueing evaluation lesson job with data ${JSON.stringify({ evalId, userId })}`,
	);
	return getBoss().then((boss) => {
		return boss.send({
			name: "llm-queue",
			data: {
				query: "evaluation-lesson",
				evalId,
				userId,
				timestamp: Date.now(),
			},
		});
	});
};

export const queueEvaluationKnowledgeGapJob = async (
	evalId: number,
	userId: string,
) => {
	log(
		`queueing evaluation knowledge gap job with data ${JSON.stringify({ evalId, userId })}`,
	);
	return getBoss().then((boss) => {
		return boss.send({
			name: "llm-queue",
			data: {
				query: "evaluationKnowledgeGap",
				evalId,
				userId,
				timestamp: Date.now(),
			},
		});
	});
};

export const queueChapterReviewJob = async (
	chapterId: number,
	userId: string,
) => {
	log(
		`queueing chapter review job with data ${JSON.stringify({ chapterId, userId })}`,
	);
	return getBoss().then((boss) => {
		return boss.send({
			name: "llm-queue",
			data: {
				query: "chapterReview",
				chapterId,
				userId,
				timestamp: Date.now(),
			},
		});
	});
};

export const findJob = async (id: string) => {
	return db
		.selectFrom("pgboss.job as j")
		.select(["id", "state"])
		.where("j.id", "=", id)
		.executeTakeFirst();
};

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
		return Object.entries(args).every(([k, v]) => {
			const jobValue = jobData[k];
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
	return { id: existingJob.id, state: existingJob.state };
};

export const findActiveLessonsJob = async (loId: number, userId: string) => {
	return findActiveJob({ query: "lessons", ...{ loId, userId } });
};

export const findActiveFlashcardsJob = async (
	chapterId: number,
	titleId: number,
	userId: string,
) => {
	return findActiveJob({
		query: "flashcards",
		...{ chapterId, titleId, userId },
	});
};

export const findActiveFeedbackJob = async (
	evalId: number,
	answerIds: number[],
	userId: string,
) => {
	return findActiveJob({
		query: "feedback",
		...{ evalId, answerIds, userId },
	});
};

export const findActiveChapterReviewJob = async (
	chapterId: number,
	userId: string,
) => {
	return findActiveJob({
		query: "chapterReview",
		...{ chapterId, userId },
	});
};
