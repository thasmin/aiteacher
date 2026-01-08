import * as z from "zod/v4";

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

// ALU Model Job Types

export const AluFeedbackJobDataSchema = z.object({
	query: z.literal("aluFeedback"),
	answerId: z.number(),
	userId: z.string(),
	timestamp: z.number(),
});

export const AluFlashcardsJobDataSchema = z.object({
	query: z.literal("aluFlashcards"),
	aluId: z.number(),
	userId: z.string(),
	timestamp: z.number(),
});

// Job type definitions using tagged unions
export type FlashcardsJob = z.infer<typeof FlashcardsJobDataSchema>;
export type FeedbackJob = z.infer<typeof FeedbackJobDataSchema>;
export type EvaluationKnowledgeGapJob = z.infer<
	typeof EvaluationKnowledgeGapJobDataSchema
>;
export type ChapterReviewJob = z.infer<typeof ChapterReviewJobDataSchema>;
export type AluFeedbackJob = z.infer<typeof AluFeedbackJobDataSchema>;
export type AluFlashcardsJob = z.infer<typeof AluFlashcardsJobDataSchema>;

// Tagged union of all job types
export type QueueJob =
	| FlashcardsJob
	| FeedbackJob
	| EvaluationKnowledgeGapJob
	| ChapterReviewJob
	| AluFeedbackJob
	| AluFlashcardsJob;

// Type guards for runtime type checking
export const isFlashcardsJob = (job: QueueJob): job is FlashcardsJob =>
	job.query === "flashcards";
export const isFeedbackJob = (job: QueueJob): job is FeedbackJob =>
	job.query === "feedback";
export const isEvaluationKnowledgeGapJob = (
	job: QueueJob,
): job is EvaluationKnowledgeGapJob => job.query === "evaluationKnowledgeGap";
export const isChapterReviewJob = (job: QueueJob): job is ChapterReviewJob =>
	job.query === "chapterReview";
export const isAluFeedbackJob = (job: QueueJob): job is AluFeedbackJob =>
	job.query === "aluFeedback";
export const isAluFlashcardsJob = (job: QueueJob): job is AluFlashcardsJob =>
	job.query === "aluFlashcards";

// Schema for validating incoming jobs from pg-boss
export const QueueJobSchema = z.object({
	name: z.string(),
	data: z.discriminatedUnion("query", [
		FlashcardsJobDataSchema,
		FeedbackJobDataSchema,
		EvaluationKnowledgeGapJobDataSchema,
		ChapterReviewJobDataSchema,
		AluFeedbackJobDataSchema,
		AluFlashcardsJobDataSchema,
	]),
});
export type JobSchema = z.infer<typeof QueueJobSchema>["data"];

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

export const createAluFeedbackJob = (
	data: Omit<z.infer<typeof AluFeedbackJobDataSchema>, "query" | "timestamp">,
): AluFeedbackJob => ({
	...data,
	query: "aluFeedback",
	timestamp: Date.now(),
});

export const createAluFlashcardsJob = (
	data: Omit<z.infer<typeof AluFlashcardsJobDataSchema>, "query" | "timestamp">,
): AluFlashcardsJob => ({
	...data,
	query: "aluFlashcards",
	timestamp: Date.now(),
});
