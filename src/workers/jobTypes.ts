import { z } from "zod";

// Base job structure
interface BaseJob<T extends string, D> {
	query: T;
	data: D;
	timestamp: number;
}

// Individual job data schemas
export const LessonsJobDataSchema = z.object({
	loId: z.number(),
	userId: z.string(),
});

export const FlashcardsJobDataSchema = z.object({
	chapterId: z.number(),
	titleId: z.number(),
	userId: z.string(),
});

export const FeedbackJobDataSchema = z.object({
	evalId: z.number(),
	answerIds: z.array(z.number()),
	userId: z.string(),
});

// Job type definitions using tagged unions
export interface LessonsJob
	extends BaseJob<"lessons", z.infer<typeof LessonsJobDataSchema>> {}
export interface FlashcardsJob
	extends BaseJob<"flashcards", z.infer<typeof FlashcardsJobDataSchema>> {}
export interface FeedbackJob
	extends BaseJob<"feedback", z.infer<typeof FeedbackJobDataSchema>> {}

// Tagged union of all job types
export type QueueJob = LessonsJob | FlashcardsJob | FeedbackJob;

// Type guards for runtime type checking
export const isLessonsJob = (job: QueueJob): job is LessonsJob =>
	job.query === "lessons";
export const isFlashcardsJob = (job: QueueJob): job is FlashcardsJob =>
	job.query === "flashcards";
export const isFeedbackJob = (job: QueueJob): job is FeedbackJob =>
	job.query === "feedback";

// Schema for validating incoming jobs
export const QueueJobSchema = z.discriminatedUnion("query", [
	z.object({
		query: z.literal("lessons"),
		data: LessonsJobDataSchema,
		timestamp: z.number(),
	}),
	z.object({
		query: z.literal("flashcards"),
		data: FlashcardsJobDataSchema,
		timestamp: z.number(),
	}),
	z.object({
		query: z.literal("feedback"),
		data: FeedbackJobDataSchema,
		timestamp: z.number(),
	}),
]);
export type JobSchema = z.infer<typeof QueueJobSchema>;

// Job creation helpers with proper typing
export const createLessonsJob = (
	data: z.infer<typeof LessonsJobDataSchema>,
): LessonsJob => ({
	query: "lessons",
	data,
	timestamp: Date.now(),
});

export const createFlashcardsJob = (
	data: z.infer<typeof FlashcardsJobDataSchema>,
): FlashcardsJob => ({
	query: "flashcards",
	data,
	timestamp: Date.now(),
});

export const createFeedbackJob = (
	data: z.infer<typeof FeedbackJobDataSchema>,
): FeedbackJob => ({
	query: "feedback",
	data,
	timestamp: Date.now(),
});
