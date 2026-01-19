/// <reference types="@cloudflare/workers-types" />

import { neon } from "@neondatabase/serverless";
import { CamelCasePlugin, Kysely } from "kysely";
import { NeonDialect } from "kysely-neon";
import type { DB } from "../../../src/lib/db/types";
import {
	isChapterReviewJob,
	isEvaluationKnowledgeGapJob,
	isFeedbackJob,
	isFlashcardsJob,
	type QueueJob,
} from "../../../src/workers/jobTypes";
import {
	handleChapterReview,
	handleEvaluationKnowledgeGap,
	handleFeedback,
	handleFlashcards,
} from "./handlers";

export interface Env {
	POSTGRES_URL: string;
	OPENAI_API_KEY: string;
	BUGSNAG_API_KEY?: string;
	LLM_QUEUE: Queue<QueueJob>;
}

// Create a Kysely instance for each request (stateless)
export function createDb(env: Env) {
	const sql = neon(env.POSTGRES_URL);
	return new Kysely<DB>({
		dialect: new NeonDialect({ neon: sql }),
		plugins: [new CamelCasePlugin()],
	});
}

async function handleJob(job: QueueJob, env: Env): Promise<void> {
	const db = createDb(env);

	if (isFlashcardsJob(job)) {
		return await handleFlashcards(job, db, env);
	}
	if (isFeedbackJob(job)) {
		return await handleFeedback(job, db, env);
	}
	if (isEvaluationKnowledgeGapJob(job)) {
		return await handleEvaluationKnowledgeGap(job, db, env);
	}
	if (isChapterReviewJob(job)) {
		return await handleChapterReview(job, db, env);
	}

	console.error("Unknown job type:", job);
}

export default {
	async queue(
		batch: MessageBatch<QueueJob>,
		env: Env,
		_ctx: ExecutionContext,
	): Promise<void> {
		for (const message of batch.messages) {
			console.log("Processing job:", message.body.query);
			try {
				await handleJob(message.body, env);
				message.ack();
				console.log("Job completed successfully:", message.body.query);
			} catch (error) {
				console.error("Job failed:", error);
				message.retry();
			}
		}
	},
};
