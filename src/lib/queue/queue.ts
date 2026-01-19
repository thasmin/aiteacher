import { log } from "../../../postgres/utils";
import type { QueueJob } from "../../workers/jobTypes";
import {
	createChapterReviewJob,
	createEvaluationKnowledgeGapJob,
	createFeedbackJob,
	createFlashcardsJob,
} from "../../workers/jobTypes";

// In development, jobs are logged but not processed (run the worker separately)
// In production (Cloudflare), the queue will be used via REST API

const sendToQueue = async (job: QueueJob): Promise<void> => {
	const queueUrl = process.env.LLM_QUEUE_URL;

	if (queueUrl) {
		// Production: Send to Cloudflare Queue via REST API
		const response = await fetch(queueUrl, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Authorization: `Bearer ${process.env.LLM_QUEUE_TOKEN}`,
			},
			body: JSON.stringify({ messages: [{ body: job }] }),
		});
		if (!response.ok) {
			throw new Error(`Failed to queue job: ${response.statusText}`);
		}
	} else {
		// Development: Log the job (run worker separately with `cd workers/llm-queue && bun run dev`)
		log(`[Dev Queue] Job queued (not processed): ${job.query}`, job);
	}
};

// Queue flashcards job
export const queueFlashcardsJob = async (
	chapterId: number,
	titleId: number,
	userId: string,
): Promise<void> => {
	const job = createFlashcardsJob({ chapterId, titleId, userId });
	log(`Queueing flashcards job: ${JSON.stringify(job)}`);
	await sendToQueue(job);
};

// Queue feedback job
export const queueFeedbackJob = async (
	evalId: number,
	answerIds: number[],
	userId: string,
): Promise<void> => {
	const job = createFeedbackJob({ evalId, answerIds, userId });
	log(`Queueing feedback job: ${JSON.stringify(job)}`);
	await sendToQueue(job);
};

// Queue evaluation knowledge gap job
export const queueEvaluationKnowledgeGapJob = async (
	evalId: number,
	userId: string,
): Promise<void> => {
	const job = createEvaluationKnowledgeGapJob({ evalId, userId });
	log(`Queueing evaluation knowledge gap job: ${JSON.stringify(job)}`);
	await sendToQueue(job);
};

// Queue chapter review job
export const queueChapterReviewJob = async (
	chapterId: number,
	userId: string,
): Promise<void> => {
	const job = createChapterReviewJob({ chapterId, userId });
	log(`Queueing chapter review job: ${JSON.stringify(job)}`);
	await sendToQueue(job);
};
