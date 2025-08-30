import { describe, expect, it } from "vitest";
import {
	createFeedbackJob,
	createFlashcardsJob,
	createLessonsJob,
	type FeedbackJob,
	FeedbackJobDataSchema,
	type FlashcardsJob,
	FlashcardsJobDataSchema,
	isFeedbackJob,
	isFlashcardsJob,
	isLessonsJob,
	type LessonsJob,
	LessonsJobDataSchema,
	type QueueJob,
	QueueJobSchema,
} from "../../../src/workers/jobTypes";

describe("Job Types", () => {
	describe("Data Schema Validation", () => {
		describe("LessonsJobDataSchema", () => {
			it("should validate valid lessons job data", () => {
				const validData = {
					loId: 123,
					userId: "user-123",
				};

				const result = LessonsJobDataSchema.parse(validData);
				expect(result).toEqual(validData);
			});

			it("should reject invalid lessons job data", () => {
				const invalidData = {
					loId: "not-a-number",
					userId: "user-123",
				};

				expect(() => LessonsJobDataSchema.parse(invalidData)).toThrow();
			});

			it("should reject missing required fields", () => {
				const incompleteData = {
					loId: 123,
					// Missing userId
				};

				expect(() => LessonsJobDataSchema.parse(incompleteData)).toThrow();
			});
		});

		describe("FlashcardsJobDataSchema", () => {
			it("should validate valid flashcards job data", () => {
				const validData = {
					chapterId: 456,
					titleId: 789,
					userId: "user-456",
				};

				const result = FlashcardsJobDataSchema.parse(validData);
				expect(result).toEqual(validData);
			});

			it("should reject invalid flashcards job data", () => {
				const invalidData = {
					chapterId: "not-a-number",
					titleId: 789,
					userId: "user-456",
				};

				expect(() => FlashcardsJobDataSchema.parse(invalidData)).toThrow();
			});

			it("should reject missing required fields", () => {
				const incompleteData = {
					chapterId: 456,
					// Missing titleId and userId
				};

				expect(() => FlashcardsJobDataSchema.parse(incompleteData)).toThrow();
			});
		});

		describe("FeedbackJobDataSchema", () => {
			it("should validate valid feedback job data", () => {
				const validData = {
					evalId: 101,
					answerIds: [1, 2, 3],
					userId: "user-101",
				};

				const result = FeedbackJobDataSchema.parse(validData);
				expect(result).toEqual(validData);
			});

			it("should reject invalid feedback job data", () => {
				const invalidData = {
					evalId: "not-a-number",
					answerIds: [1, 2, 3],
					userId: "user-101",
				};

				expect(() => FeedbackJobDataSchema.parse(invalidData)).toThrow();
			});

			it("should reject invalid answerIds array", () => {
				const invalidData = {
					evalId: 101,
					answerIds: ["not", "numbers"],
					userId: "user-101",
				};

				expect(() => FeedbackJobDataSchema.parse(invalidData)).toThrow();
			});

			it("should reject missing required fields", () => {
				const incompleteData = {
					evalId: 101,
					// Missing answerIds and userId
				};

				expect(() => FeedbackJobDataSchema.parse(incompleteData)).toThrow();
			});
		});
	});

	describe("QueueJobSchema Validation", () => {
		it("should validate valid lessons job", () => {
			const validJob = {
				query: "lessons" as const,
				data: {
					loId: 123,
					userId: "user-123",
				},
				timestamp: Date.now(),
			};

			const result = QueueJobSchema.parse(validJob);
			expect(result).toEqual(validJob);
		});

		it("should validate valid flashcards job", () => {
			const validJob = {
				query: "flashcards" as const,
				data: {
					chapterId: 456,
					titleId: 789,
					userId: "user-456",
				},
				timestamp: Date.now(),
			};

			const result = QueueJobSchema.parse(validJob);
			expect(result).toEqual(validJob);
		});

		it("should validate valid feedback job", () => {
			const validJob = {
				query: "feedback" as const,
				data: {
					evalId: 101,
					answerIds: [1, 2, 3],
					userId: "user-101",
				},
				timestamp: Date.now(),
			};

			const result = QueueJobSchema.parse(validJob);
			expect(result).toEqual(validJob);
		});

		it("should reject unknown query types", () => {
			const invalidJob = {
				query: "unknown",
				data: {
					someField: "value",
				},
				timestamp: Date.now(),
			};

			expect(() => QueueJobSchema.parse(invalidJob)).toThrow();
		});

		it("should reject jobs with wrong data structure for query type", () => {
			const invalidJob = {
				query: "lessons",
				data: {
					chapterId: 456, // Wrong data structure for lessons job
					titleId: 789,
					userId: "user-456",
				},
				timestamp: Date.now(),
			};

			expect(() => QueueJobSchema.parse(invalidJob)).toThrow();
		});

		it("should reject jobs missing timestamp", () => {
			const invalidJob = {
				query: "lessons",
				data: {
					loId: 123,
					userId: "user-123",
				},
				// Missing timestamp
			};

			expect(() => QueueJobSchema.parse(invalidJob)).toThrow();
		});
	});

	describe("Type Guards", () => {
		const lessonsJob: LessonsJob = {
			query: "lessons",
			data: { loId: 123, userId: "user-123" },
			timestamp: Date.now(),
		};

		const flashcardsJob: FlashcardsJob = {
			query: "flashcards",
			data: { chapterId: 456, titleId: 789, userId: "user-456" },
			timestamp: Date.now(),
		};

		const feedbackJob: FeedbackJob = {
			query: "feedback",
			data: { evalId: 101, answerIds: [1, 2, 3], userId: "user-101" },
			timestamp: Date.now(),
		};

		describe("isLessonsJob", () => {
			it("should return true for lessons jobs", () => {
				expect(isLessonsJob(lessonsJob)).toBe(true);
			});

			it("should return false for non-lessons jobs", () => {
				expect(isLessonsJob(flashcardsJob)).toBe(false);
				expect(isLessonsJob(feedbackJob)).toBe(false);
			});
		});

		describe("isFlashcardsJob", () => {
			it("should return true for flashcards jobs", () => {
				expect(isFlashcardsJob(flashcardsJob)).toBe(true);
			});

			it("should return false for non-flashcards jobs", () => {
				expect(isFlashcardsJob(lessonsJob)).toBe(false);
				expect(isFlashcardsJob(feedbackJob)).toBe(false);
			});
		});

		describe("isFeedbackJob", () => {
			it("should return true for feedback jobs", () => {
				expect(isFeedbackJob(feedbackJob)).toBe(true);
			});

			it("should return false for non-feedback jobs", () => {
				expect(isFeedbackJob(lessonsJob)).toBe(false);
				expect(isFeedbackJob(flashcardsJob)).toBe(false);
			});
		});
	});

	describe("Job Creation Helpers", () => {
		describe("createLessonsJob", () => {
			it("should create a valid lessons job", () => {
				const data = { loId: 123, userId: "user-123" };
				const job = createLessonsJob(data);

				expect(job.query).toBe("lessons");
				expect(job.data).toEqual(data);
				expect(job.timestamp).toBeTypeOf("number");
				expect(job.timestamp).toBeGreaterThan(0);
			});

			it("should create jobs with current timestamp", () => {
				const before = Date.now();
				const job = createLessonsJob({ loId: 123, userId: "user-123" });
				const after = Date.now();

				expect(job.timestamp).toBeGreaterThanOrEqual(before);
				expect(job.timestamp).toBeLessThanOrEqual(after);
			});
		});

		describe("createFlashcardsJob", () => {
			it("should create a valid flashcards job", () => {
				const data = { chapterId: 456, titleId: 789, userId: "user-456" };
				const job = createFlashcardsJob(data);

				expect(job.query).toBe("flashcards");
				expect(job.data).toEqual(data);
				expect(job.timestamp).toBeTypeOf("number");
				expect(job.timestamp).toBeGreaterThan(0);
			});

			it("should create jobs with current timestamp", () => {
				const before = Date.now();
				const job = createFlashcardsJob({
					chapterId: 456,
					titleId: 789,
					userId: "user-456",
				});
				const after = Date.now();

				expect(job.timestamp).toBeGreaterThanOrEqual(before);
				expect(job.timestamp).toBeLessThanOrEqual(after);
			});
		});

		describe("createFeedbackJob", () => {
			it("should create a valid feedback job", () => {
				const data = { evalId: 101, answerIds: [1, 2, 3], userId: "user-101" };
				const job = createFeedbackJob(data);

				expect(job.query).toBe("feedback");
				expect(job.data).toEqual(data);
				expect(job.timestamp).toBeTypeOf("number");
				expect(job.timestamp).toBeGreaterThan(0);
			});

			it("should create jobs with current timestamp", () => {
				const before = Date.now();
				const job = createFeedbackJob({
					evalId: 101,
					answerIds: [1, 2, 3],
					userId: "user-101",
				});
				const after = Date.now();

				expect(job.timestamp).toBeGreaterThanOrEqual(before);
				expect(job.timestamp).toBeLessThanOrEqual(after);
			});
		});
	});

	describe("Type Safety", () => {
		it("should maintain type safety with discriminated unions", () => {
			const jobs: QueueJob[] = [
				createLessonsJob({ loId: 123, userId: "user-123" }),
				createFlashcardsJob({
					chapterId: 456,
					titleId: 789,
					userId: "user-456",
				}),
				createFeedbackJob({
					evalId: 101,
					answerIds: [1, 2, 3],
					userId: "user-101",
				}),
			];

			for (const job of jobs) {
				if (isLessonsJob(job)) {
					// TypeScript should know this is a LessonsJob
					expect(job.data.loId).toBeTypeOf("number");
					expect(job.data.userId).toBeTypeOf("string");
					// @ts-expect-error - chapterId should not exist on lessons job
					expect(job.data.chapterId).toBeUndefined();
				} else if (isFlashcardsJob(job)) {
					// TypeScript should know this is a FlashcardsJob
					expect(job.data.chapterId).toBeTypeOf("number");
					expect(job.data.titleId).toBeTypeOf("number");
					expect(job.data.userId).toBeTypeOf("string");
					// @ts-expect-error - loId should not exist on flashcards job
					expect(job.data.loId).toBeUndefined();
				} else if (isFeedbackJob(job)) {
					// TypeScript should know this is a FeedbackJob
					expect(job.data.evalId).toBeTypeOf("number");
					expect(Array.isArray(job.data.answerIds)).toBe(true);
					expect(job.data.userId).toBeTypeOf("string");
					// @ts-expect-error - loId should not exist on feedback job
					expect(job.data.loId).toBeUndefined();
				}
			}
		});
	});
});
