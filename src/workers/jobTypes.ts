import * as z from "zod/v4";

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

// Job type definitions
export type AluFeedbackJob = z.infer<typeof AluFeedbackJobDataSchema>;
export type AluFlashcardsJob = z.infer<typeof AluFlashcardsJobDataSchema>;

// Tagged union of all job types
export type QueueJob = AluFeedbackJob | AluFlashcardsJob;

// Type guards for runtime type checking
export const isAluFeedbackJob = (job: QueueJob): job is AluFeedbackJob =>
	job.query === "aluFeedback";
export const isAluFlashcardsJob = (job: QueueJob): job is AluFlashcardsJob =>
	job.query === "aluFlashcards";

// Schema for validating incoming jobs from pg-boss
export const QueueJobSchema = z.object({
	name: z.string(),
	data: z.discriminatedUnion("query", [
		AluFeedbackJobDataSchema,
		AluFlashcardsJobDataSchema,
	]),
});
export type JobSchema = z.infer<typeof QueueJobSchema>["data"];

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
