/// <reference types="@cloudflare/workers-types" />

import { neon } from "@neondatabase/serverless";
import { CamelCasePlugin, Kysely } from "kysely";
import { NeonDialect } from "kysely-neon";
import { log, logError } from "../../../postgres/utils";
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

	logError(`Unknown job type: ${JSON.stringify(job)}`);
}

export default {
	// Fetch handler - sends jobs to queue for local development
	async fetch(request: Request, env: Env): Promise<Response> {
		if (request.method === "GET") {
			return new Response("LLM Queue Worker is running", { status: 200 });
		}

		if (request.method === "POST") {
			try {
				// Accept same format as Cloudflare Queue API: { body: job }
				const data = (await request.json()) as { body: QueueJob };
				const job = data.body;

				log(`Sending job to local queue: ${job.query}`);
				await env.LLM_QUEUE.send(job);

				return new Response(JSON.stringify({ success: true }), {
					status: 200,
					headers: { "Content-Type": "application/json" },
				});
			} catch (error) {
				logError("Failed to queue job", error as Error);
				return new Response(
					JSON.stringify({ error: String(error) }),
					{ status: 500, headers: { "Content-Type": "application/json" } },
				);
			}
		}

		return new Response("Method not allowed", { status: 405 });
	},

	async queue(
		batch: MessageBatch<QueueJob>,
		env: Env,
		_ctx: ExecutionContext,
	): Promise<void> {
		for (const message of batch.messages) {
			log(`Processing job: ${message.body.query}`);
			try {
				await handleJob(message.body, env);
				message.ack();
				log(`Job completed: ${message.body.query}`);
			} catch (error) {
				logError(`Job failed: ${message.body.query}`, error as Error);
				message.retry();
			}
		}
	},
};
