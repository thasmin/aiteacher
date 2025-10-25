import { beforeEach, describe, expect, it, vi } from "vitest";

// Mock only external dependencies, not our own implementation
vi.mock("@bugsnag/js");
vi.mock("../../../postgres/utils", () => ({
	log: vi.fn(),
	logError: vi.fn(),
}));

// Mock PgBoss constructor and instance
const mockSend = vi.fn();
const mockBossInstance = {
	send: mockSend,
	on: vi.fn(),
	start: vi.fn().mockResolvedValue(undefined),
};

const PgBossMock = vi.fn(function (this: any, _config?: any) {
	return mockBossInstance;
});
vi.mock("pg-boss", () => ({
	default: PgBossMock,
}));

// Mock database with more realistic behavior
const mockJobs: any[] = [];
const mockDb = {
	selectFrom: vi.fn().mockReturnValue({
		select: vi.fn().mockReturnValue({
			where: vi.fn().mockReturnValue({
				where: vi.fn().mockReturnValue({
					execute: vi.fn().mockResolvedValue(mockJobs),
				}),
			}),
		}),
	}),
};

vi.mock("../../../src/lib/db/db", () => ({
	default: mockDb,
}));

// Import the real implementation after mocking dependencies
const {
	getBoss,
	queueLessonsJob,
	queueFlashcardsJob,
	queueFeedbackJob,
	findActiveLessonsJob,
	findActiveFlashcardsJob,
	findActiveFeedbackJob,
} = await import("../../../src/workers/pgBoss");

describe("PgBoss Functions - Improved Tests", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockSend.mockResolvedValue("job-id-123");
		mockJobs.length = 0; // Clear mock jobs array
	});

	describe("getBoss function - Real Implementation", () => {
		it("should create PgBoss instance with connection string", async () => {
			const originalEnv = process.env.POSTGRES_URL;

			await getBoss();

			// Should be called with the current POSTGRES_URL environment variable
			const expectedUrl =
				process.env.POSTGRES_URL ||
				"postgresql://test:test@localhost:7330/aiteacher_test";

			expect(PgBossMock).toHaveBeenCalledWith({
				connectionString: expectedUrl,
			});
			expect(mockBossInstance.on).toHaveBeenCalledWith(
				"error",
				expect.any(Function),
			);
			expect(mockBossInstance.start).toHaveBeenCalled();

			process.env.POSTGRES_URL = originalEnv;
		});

		it("should set up error handler correctly", async () => {
			await getBoss();

			expect(mockBossInstance.on).toHaveBeenCalledWith(
				"error",
				expect.any(Function),
			);

			// Test the error handler
			const errorHandler = mockBossInstance.on.mock.calls[0][1];
			const testError = new Error("Test error");

			// Should not throw when error handler is called
			expect(() => errorHandler(testError)).not.toThrow();
		});
	});

	describe("Queue Functions - Real Implementation Logic", () => {
		describe("queueLessonsJob", () => {
			it("should call getBoss and send with correct structure", async () => {
				const loId = 123;
				const userId = "user-123";
				const before = Date.now();

				const result = await queueLessonsJob(loId, userId);

				const after = Date.now();
				expect(result).toBe("job-id-123");
				expect(mockSend).toHaveBeenCalledWith({
					name: "llm-queue",
					data: {
						query: "lessons",
						loId,
						userId,
						timestamp: expect.any(Number),
					},
				});

				const callArgs = mockSend.mock.calls[0][0];
				expect(callArgs.data.timestamp).toBeGreaterThanOrEqual(before);
				expect(callArgs.data.timestamp).toBeLessThanOrEqual(after);
			});

			it("should handle different parameter types correctly", async () => {
				await queueLessonsJob(999, "different-user");

				expect(mockSend).toHaveBeenCalledWith({
					name: "llm-queue",
					data: {
						query: "lessons",
						loId: 999,
						userId: "different-user",
						timestamp: expect.any(Number),
					},
				});
			});
		});

		describe("queueFlashcardsJob", () => {
			it("should call getBoss and send with correct structure", async () => {
				const chapterId = 456;
				const titleId = 789;
				const userId = "user-456";

				const result = await queueFlashcardsJob(chapterId, titleId, userId);

				expect(result).toBe("job-id-123");
				expect(mockSend).toHaveBeenCalledWith({
					name: "llm-queue",
					data: {
						query: "flashcards",
						chapterId,
						titleId,
						userId,
						timestamp: expect.any(Number),
					},
				});
			});
		});

		describe("queueFeedbackJob", () => {
			it("should call getBoss and send with correct structure", async () => {
				const evalId = 101;
				const answerIds = [1, 2, 3];
				const userId = "user-101";

				const result = await queueFeedbackJob(evalId, answerIds, userId);

				expect(result).toBe("job-id-123");
				expect(mockSend).toHaveBeenCalledWith({
					name: "llm-queue",
					data: {
						query: "feedback",
						evalId,
						answerIds,
						userId,
						timestamp: expect.any(Number),
					},
				});
			});

			it("should handle empty answer arrays", async () => {
				await queueFeedbackJob(101, [], "user-101");

				expect(mockSend).toHaveBeenCalledWith({
					name: "llm-queue",
					data: {
						query: "feedback",
						evalId: 101,
						answerIds: [],
						userId: "user-101",
						timestamp: expect.any(Number),
					},
				});
			});

			it("should handle large answer arrays", async () => {
				const largeAnswerIds = Array.from({ length: 100 }, (_, i) => i + 1);
				await queueFeedbackJob(101, largeAnswerIds, "user-101");

				expect(mockSend).toHaveBeenCalledWith({
					name: "llm-queue",
					data: {
						query: "feedback",
						evalId: 101,
						answerIds: largeAnswerIds,
						userId: "user-101",
						timestamp: expect.any(Number),
					},
				});
			});
		});
	});

	describe("FindActive Functions - Real Implementation Logic", () => {
		describe("findActiveLessonsJob", () => {
			it("should return null when no active jobs exist", async () => {
				const result = await findActiveLessonsJob(123, "user-123");
				expect(result).toBeNull();
			});

			it("should query database with correct parameters", async () => {
				await findActiveLessonsJob(123, "user-123");

				expect(mockDb.selectFrom).toHaveBeenCalledWith("pgboss.job as j");
				expect(mockDb.selectFrom().select).toHaveBeenCalledWith([
					"id",
					"data",
					"state",
				]);
				expect(mockDb.selectFrom().select().where).toHaveBeenCalledWith(
					"j.name",
					"=",
					"llm-queue",
				);
				expect(mockDb.selectFrom().select().where().where).toHaveBeenCalledWith(
					"j.state",
					"in",
					["active", "created", "retry"],
				);
			});

			it("should find active lessons job with correct matching logic", async () => {
				// Add a mock job that should match
				mockJobs.push({
					id: "test-job-1",
					data: {
						query: "lessons",
						loId: 123,
						userId: "user-123",
						timestamp: Date.now(),
					},
					state: "active",
				});

				const result = await findActiveLessonsJob(123, "user-123");
				expect(result).toStrictEqual({ id: "test-job-1", state: "active" });
			});

			it("should find created lessons job", async () => {
				mockJobs.push({
					id: "test-job-2",
					data: {
						query: "lessons",
						loId: 456,
						userId: "user-456",
						timestamp: Date.now(),
					},
					state: "created",
				});

				const result = await findActiveLessonsJob(456, "user-456");
				expect(result).toStrictEqual({ id: "test-job-2", state: "created" });
			});

			it("should find retry lessons job", async () => {
				mockJobs.push({
					id: "test-job-3",
					data: {
						query: "lessons",
						loId: 789,
						userId: "user-789",
						timestamp: Date.now(),
					},
					state: "retry",
				});

				const result = await findActiveLessonsJob(789, "user-789");
				expect(result).toStrictEqual({ id: "test-job-3", state: "retry" });
			});

			it("should not find jobs with different parameters", async () => {
				mockJobs.push({
					id: "test-job-4",
					data: {
						query: "lessons",
						loId: 123,
						userId: "different-user",
						timestamp: Date.now(),
					},
					state: "active",
				});

				const result = await findActiveLessonsJob(123, "user-123");
				expect(result).toBeNull();
			});

			it("should not find jobs with different query types", async () => {
				mockJobs.push({
					id: "test-job-5",
					data: {
						query: "flashcards", // Different query type
						loId: 123,
						userId: "user-123",
						timestamp: Date.now(),
					},
					state: "active",
				});

				const result = await findActiveLessonsJob(123, "user-123");
				expect(result).toBeNull();
			});

			it("should handle jobs with null data", async () => {
				mockJobs.push({
					id: "test-job-6",
					data: null,
					state: "active",
				});

				const result = await findActiveLessonsJob(123, "user-123");
				expect(result).toBeNull();
			});
		});

		describe("findActiveFlashcardsJob", () => {
			it("should return null when no active jobs exist", async () => {
				const result = await findActiveFlashcardsJob(456, 789, "user-456");
				expect(result).toBeNull();
			});

			it("should find active flashcards job with correct matching logic", async () => {
				mockJobs.push({
					id: "test-flashcard-job-1",
					data: {
						query: "flashcards",
						chapterId: 456,
						titleId: 789,
						userId: "user-456",
						timestamp: Date.now(),
					},
					state: "active",
				});

				const result = await findActiveFlashcardsJob(456, 789, "user-456");
				expect(result).toStrictEqual({
					id: "test-flashcard-job-1",
					state: "active",
				});
			});

			it("should not find jobs with different parameters", async () => {
				mockJobs.push({
					id: "test-flashcard-job-2",
					data: {
						query: "flashcards",
						chapterId: 456,
						titleId: 999,
						userId: "user-456", // Different titleId
						timestamp: Date.now(),
					},
					state: "active",
				});

				const result = await findActiveFlashcardsJob(456, 789, "user-456");
				expect(result).toBeNull();
			});

			it("should match all parameters exactly", async () => {
				mockJobs.push({
					id: "test-flashcard-job-3",
					data: {
						query: "flashcards",
						chapterId: 456,
						titleId: 789,
						userId: "different-user", // Different userId
						timestamp: Date.now(),
					},
					state: "active",
				});

				const result = await findActiveFlashcardsJob(456, 789, "user-456");
				expect(result).toBeNull();
			});
		});

		describe("findActiveFeedbackJob", () => {
			it("should return null when no active jobs exist", async () => {
				const result = await findActiveFeedbackJob(101, [1, 2, 3], "user-101");
				expect(result).toBeNull();
			});

			it("should find active feedback job with correct array matching", async () => {
				mockJobs.push({
					id: "test-feedback-job-1",
					data: {
						query: "feedback",
						evalId: 101,
						answerIds: [1, 2, 3],
						userId: "user-101",
						timestamp: Date.now(),
					},
					state: "active",
				});

				const result = await findActiveFeedbackJob(101, [1, 2, 3], "user-101");
				expect(result).toStrictEqual({
					id: "test-feedback-job-1",
					state: "active",
				});
			});

			it("should handle different answer ID arrays correctly", async () => {
				mockJobs.push({
					id: "test-feedback-job-2",
					data: {
						query: "feedback",
						evalId: 101,
						answerIds: [1, 2],
						userId: "user-101", // Different length
						timestamp: Date.now(),
					},
					state: "active",
				});

				const result = await findActiveFeedbackJob(101, [1, 2, 3], "user-101");
				expect(result).toBeNull();
			});

			it("should be sensitive to array order", async () => {
				mockJobs.push({
					id: "test-feedback-job-3",
					data: {
						query: "feedback",
						evalId: 101,
						answerIds: [3, 2, 1],
						userId: "user-101", // Different order
						timestamp: Date.now(),
					},
					state: "active",
				});

				const result = await findActiveFeedbackJob(101, [1, 2, 3], "user-101");
				expect(result).toBeNull();
			});

			it("should handle empty answer arrays", async () => {
				mockJobs.push({
					id: "test-feedback-job-4",
					data: {
						query: "feedback",
						evalId: 101,
						answerIds: [],
						userId: "user-101",
						timestamp: Date.now(),
					},
					state: "active",
				});

				const result = await findActiveFeedbackJob(101, [], "user-101");
				expect(result).toStrictEqual({
					id: "test-feedback-job-4",
					state: "active",
				});
			});

			it("should not match empty array with non-empty array", async () => {
				mockJobs.push({
					id: "test-feedback-job-5",
					data: {
						query: "feedback",
						evalId: 101,
						answerIds: [],
						userId: "user-101",
						timestamp: Date.now(),
					},
					state: "active",
				});

				const result = await findActiveFeedbackJob(101, [1], "user-101");
				expect(result).toBeNull();
			});

			it("should handle non-array answerIds gracefully", async () => {
				mockJobs.push({
					id: "test-feedback-job-6",
					data: {
						query: "feedback",
						evalId: 101,
						answerIds: "not-an-array",
						userId: "user-101",
						timestamp: Date.now(),
					},
					state: "active",
				});

				const result = await findActiveFeedbackJob(101, [1, 2, 3], "user-101");
				expect(result).toBeNull();
			});
		});
	});

	describe("Error Handling - Real Implementation", () => {
		it("should handle database connection errors gracefully", async () => {
			const dbError = new Error("Database connection failed");
			mockDb
				.selectFrom()
				.select()
				.where()
				.where()
				.execute.mockRejectedValueOnce(dbError);

			await expect(findActiveLessonsJob(123, "user-123")).rejects.toThrow(
				"Database connection failed",
			);
		});

		it("should handle PgBoss connection errors", async () => {
			mockBossInstance.start.mockRejectedValueOnce(
				new Error("PgBoss connection failed"),
			);

			await expect(getBoss()).rejects.toThrow("PgBoss connection failed");
		});

		it("should handle job sending errors", async () => {
			mockSend.mockRejectedValueOnce(new Error("Job sending failed"));

			await expect(queueLessonsJob(123, "user-123")).rejects.toThrow(
				"Job sending failed",
			);
		});

		it("should handle malformed job data in database", async () => {
			mockJobs.push({
				id: "malformed-job",
				data: "not-an-object",
				state: "active",
			});

			// Should not crash, should return null
			const result = await findActiveLessonsJob(123, "user-123");
			expect(result).toBeNull();
		});
	});

	describe("Data Integrity Tests", () => {
		it("should maintain consistent timestamp format", async () => {
			const before = Date.now();
			await queueLessonsJob(123, "user-123");
			const after = Date.now();

			const callArgs = mockSend.mock.calls[0][0];
			expect(callArgs.data.timestamp).toBeGreaterThanOrEqual(before);
			expect(callArgs.data.timestamp).toBeLessThanOrEqual(after);
			expect(typeof callArgs.data.timestamp).toBe("number");
		});

		it("should preserve all required fields through queue operations", async () => {
			const testCases = [
				{
					name: "lessons",
					fn: () => queueLessonsJob(123, "user-123"),
					expectedData: { loId: 123, userId: "user-123" },
				},
				{
					name: "flashcards",
					fn: () => queueFlashcardsJob(456, 789, "user-456"),
					expectedData: { chapterId: 456, titleId: 789, userId: "user-456" },
				},
				{
					name: "feedback",
					fn: () => queueFeedbackJob(101, [1, 2], "user-101"),
					expectedData: { evalId: 101, answerIds: [1, 2], userId: "user-101" },
				},
			];

			for (const testCase of testCases) {
				vi.clearAllMocks();
				await testCase.fn();

				expect(mockSend).toHaveBeenCalledWith({
					name: "llm-queue",
					data: {
						query: testCase.name,
						...testCase.expectedData,
						timestamp: expect.any(Number),
					},
				});
			}
		});
	});
});

// Keep some API contract tests but mark them clearly
describe("PgBoss API Contract Tests (For Reference)", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockSend.mockResolvedValue("job-id-123");
	});

	it("should maintain consistent job structure across all queue functions", async () => {
		const functions = [
			{ fn: () => queueLessonsJob(123, "user"), query: "lessons" },
			{ fn: () => queueFlashcardsJob(1, 2, "user"), query: "flashcards" },
			{ fn: () => queueFeedbackJob(1, [1], "user"), query: "feedback" },
		];

		for (const { fn, query } of functions) {
			vi.clearAllMocks();
			await fn();

			const call = mockSend.mock.calls[0][0];
			expect(call).toEqual({
				name: "llm-queue",
				data: expect.objectContaining({
					query,
					timestamp: expect.any(Number),
				}),
			});
		}
	});
});
