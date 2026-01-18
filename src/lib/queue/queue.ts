import type { QueueJob } from "../../workers/jobTypes";
import {
	createChapterReviewJob,
	createEvaluationKnowledgeGapJob,
	createFeedbackJob,
	createFlashcardsJob,
} from "../../workers/jobTypes";

// Type for Cloudflare Queue binding
// This matches the Cloudflare Workers Queue interface
export interface LLMQueue {
	send(message: QueueJob): Promise<void>;
}

// Helper to send a job to the queue
export const sendToQueue = async (
	queue: LLMQueue,
	job: QueueJob,
): Promise<void> => {
	await queue.send(job);
};

// Queue flashcards job
export const queueFlashcardsJob = async (
	queue: LLMQueue,
	chapterId: number,
	titleId: number,
	userId: string,
): Promise<void> => {
	const job = createFlashcardsJob({ chapterId, titleId, userId });
	console.log(`Queueing flashcards job: ${JSON.stringify(job)}`);
	await sendToQueue(queue, job);
};

// Queue feedback job
export const queueFeedbackJob = async (
	queue: LLMQueue,
	evalId: number,
	answerIds: number[],
	userId: string,
): Promise<void> => {
	const job = createFeedbackJob({ evalId, answerIds, userId });
	console.log(`Queueing feedback job: ${JSON.stringify(job)}`);
	await sendToQueue(queue, job);
};

// Queue evaluation knowledge gap job
export const queueEvaluationKnowledgeGapJob = async (
	queue: LLMQueue,
	evalId: number,
	userId: string,
): Promise<void> => {
	const job = createEvaluationKnowledgeGapJob({ evalId, userId });
	console.log(`Queueing evaluation knowledge gap job: ${JSON.stringify(job)}`);
	await sendToQueue(queue, job);
};

// Queue chapter review job
export const queueChapterReviewJob = async (
	queue: LLMQueue,
	chapterId: number,
	userId: string,
): Promise<void> => {
	const job = createChapterReviewJob({ chapterId, userId });
	console.log(`Queueing chapter review job: ${JSON.stringify(job)}`);
	await sendToQueue(queue, job);
};
