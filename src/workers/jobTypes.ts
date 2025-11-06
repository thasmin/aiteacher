import * as z from "zod/v4";

// Individual job data schemas
export const LessonsJobDataSchema = z.object({
	query: z.literal("lessons"),
	loId: z.number(),
	userId: z.string(),
	timestamp: z.number(),
});

export const FlashcardsJobDataSchema = z.object({
	query: z.literal("flashcards"),
	chapterId: z.number(),
	titleId: z.number(),
	userId: z.string(),
	timestamp: z.number(),
});

export const FeedbackJobDataSchema = z.object({
	query: z.literal("feedback"),
	evalId: z.number(),
	answerIds: z.array(z.number()),
	userId: z.string(),
	timestamp: z.number(),
});

export const EvaluationKnowledgeGapJobDataSchema = z.object({
	query: z.literal("evaluationKnowledgeGap"),
	evalId: z.number(),
	userId: z.string(),
	timestamp: z.number(),
});

export const ChapterReviewJobDataSchema = z.object({
	query: z.literal("chapterReview"),
	chapterId: z.number(),
	userId: z.string(),
	timestamp: z.number(),
});

// Job type definitions using tagged unions
export type LessonsJob = z.infer<typeof LessonsJobDataSchema>;
export type FlashcardsJob = z.infer<typeof FlashcardsJobDataSchema>;
export type FeedbackJob = z.infer<typeof FeedbackJobDataSchema>;
export type EvaluationKnowledgeGapJob = z.infer<
	typeof EvaluationKnowledgeGapJobDataSchema
>;
export type ChapterReviewJob = z.infer<typeof ChapterReviewJobDataSchema>;

// Tagged union of all job types
export type QueueJob =
	| LessonsJob
	| FlashcardsJob
	| FeedbackJob
	| EvaluationKnowledgeGapJob
	| ChapterReviewJob;

// Type guards for runtime type checking
export const isLessonsJob = (job: QueueJob): job is LessonsJob =>
	job.query === "lessons";
export const isFlashcardsJob = (job: QueueJob): job is FlashcardsJob =>
	job.query === "flashcards";
export const isFeedbackJob = (job: QueueJob): job is FeedbackJob =>
	job.query === "feedback";
export const isEvaluationKnowledgeGapJob = (
	job: QueueJob,
): job is EvaluationKnowledgeGapJob => job.query === "evaluationKnowledgeGap";
export const isChapterReviewJob = (job: QueueJob): job is ChapterReviewJob =>
	job.query === "chapterReview";

// Schema for validating incoming jobs from pg-boss
export const QueueJobSchema = z.object({
	name: z.string(),
	data: z.discriminatedUnion("query", [
		LessonsJobDataSchema,
		FlashcardsJobDataSchema,
		FeedbackJobDataSchema,
		EvaluationKnowledgeGapJobDataSchema,
		ChapterReviewJobDataSchema,
	]),
});
export type JobSchema = z.infer<typeof QueueJobSchema>["data"];

// Job creation helpers with proper typing
export const createLessonsJob = (
	data: Omit<z.infer<typeof LessonsJobDataSchema>, "query" | "timestamp">,
): LessonsJob => ({
	...data,
	query: "lessons",
	timestamp: Date.now(),
});

export const createFlashcardsJob = (
	data: Omit<z.infer<typeof FlashcardsJobDataSchema>, "query" | "timestamp">,
): FlashcardsJob => ({
	...data,
	query: "flashcards",
	timestamp: Date.now(),
});

export const createFeedbackJob = (
	data: Omit<z.infer<typeof FeedbackJobDataSchema>, "query" | "timestamp">,
): FeedbackJob => ({
	...data,
	query: "feedback",
	timestamp: Date.now(),
});

export const createEvaluationKnowledgeGapJob = (
	data: Omit<
		z.infer<typeof EvaluationKnowledgeGapJobDataSchema>,
		"query" | "timestamp"
	>,
): EvaluationKnowledgeGapJob => ({
	...data,
	query: "evaluationKnowledgeGap",
	timestamp: Date.now(),
});

export const createChapterReviewJob = (
	data: Omit<z.infer<typeof ChapterReviewJobDataSchema>, "query" | "timestamp">,
): ChapterReviewJob => ({
	...data,
	query: "chapterReview",
	timestamp: Date.now(),
});
