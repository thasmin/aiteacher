import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createTestAlu,
	createTestAluAnswer,
	createTestAluQuestion,
	createTestAluSession,
	createTestTitle,
	createTestUser,
	createTestZone,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { testDb } from "../../db/test-db";

const mockGenerateFlashcardsForAlu = vi.fn();
vi.mock("../../../src/lib/openai/generateFlashcardsForAlu", () => ({
	default: mockGenerateFlashcardsForAlu,
}));
const mockPublishAluFeedbackUpdate = vi.fn();
vi.mock("../../../src/lib/redis", () => ({
	publishAluFeedbackUpdate: mockPublishAluFeedbackUpdate,
}));
const mockStreamAluFeedback = vi.fn();
vi.mock("../../../src/lib/openai/operations", () => ({
	default: {
		stream: {
			aluFeedback: mockStreamAluFeedback,
		},
	},
}));
const mockSend = vi.fn();
const mockGetBoss = vi.fn().mockResolvedValue({
	send: mockSend,
});
vi.mock("../../../src/workers/pgBoss", () => ({
	getBoss: mockGetBoss,
}));

const { handleJob } = await import("../../../src/workers/llmQueueWorker");

describe("LLM Queue Worker - ALU Handlers", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("handleAluFeedbackJob", () => {
		it("should generate feedback for incorrect answer", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id, {
				scenario: "Test scenario for feedback",
			});
			const question = await createTestAluQuestion(alu.id, {
				num: 1,
				text: "Test question?",
				options: ["A", "B", "C", "D"],
				correctOption: 0,
			});
			const session = await createTestAluSession(alu.id, user.id);
			const answer = await createTestAluAnswer(session.id, question.id, {
				selectedOption: 1, // Wrong answer
				isCorrect: false,
				confidence: 4,
			});

			// Mock the streaming operation
			mockStreamAluFeedback.mockImplementation(async (_params, callbacks) => {
				callbacks.onDelta?.("Test ");
				callbacks.onDelta?.("feedback");
				callbacks.onComplete?.("Test feedback");
			});

			const job = {
				name: "llm-queue",
				data: {
					query: "aluFeedback" as const,
					answerId: answer.id,
					userId: user.id,
					timestamp: Date.now(),
				},
			};

			await handleJob(job);

			// Verify streaming was called with correct parameters
			expect(mockStreamAluFeedback).toHaveBeenCalledWith(
				expect.objectContaining({
					titleName: title.name,
					questionText: "Test question?",
					answerText: "B",
					correctAnswer: "A",
				}),
				expect.objectContaining({
					onDelta: expect.any(Function),
					onComplete: expect.any(Function),
					onError: expect.any(Function),
				}),
			);

			// Verify publish was called during streaming
			expect(mockPublishAluFeedbackUpdate).toHaveBeenCalled();
		});

		it("should skip feedback for correct answer and mark as complete", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id, {
				scenario: "Test scenario",
			});
			const question = await createTestAluQuestion(alu.id, {
				num: 1,
				text: "Test question?",
				correctOption: 0,
			});
			const session = await createTestAluSession(alu.id, user.id);
			const answer = await createTestAluAnswer(session.id, question.id, {
				selectedOption: 0, // Correct answer
				isCorrect: true,
				confidence: 5,
			});

			const job = {
				name: "llm-queue",
				data: {
					query: "aluFeedback" as const,
					answerId: answer.id,
					userId: user.id,
					timestamp: Date.now(),
				},
			};

			await handleJob(job);

			// Should not call the streaming operation for correct answers
			expect(mockStreamAluFeedback).not.toHaveBeenCalled();

			// Should mark as complete
			const updatedAnswer = await testDb
				.selectFrom("aluAnswers")
				.select("isComplete")
				.where("id", "=", answer.id)
				.executeTakeFirst();

			expect(updatedAnswer?.isComplete).toBe(true);
		});

		it("should handle non-existent answer gracefully", async () => {
			const user = await createTestUser();

			const job = {
				name: "llm-queue",
				data: {
					query: "aluFeedback" as const,
					answerId: 99999, // Non-existent
					userId: user.id,
					timestamp: Date.now(),
				},
			};

			// Should not throw
			await expect(handleJob(job)).resolves.not.toThrow();

			// Should not call the streaming operation
			expect(mockStreamAluFeedback).not.toHaveBeenCalled();
		});

		it("should publish multiple updates during streaming deltas", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id, {
				scenario: "Test scenario for streaming",
			});
			const question = await createTestAluQuestion(alu.id, {
				num: 1,
				text: "Streaming test question?",
				options: ["A", "B", "C", "D"],
				correctOption: 0,
			});
			const session = await createTestAluSession(alu.id, user.id);
			const answer = await createTestAluAnswer(session.id, question.id, {
				selectedOption: 2, // Wrong answer
				isCorrect: false,
				confidence: 3,
			});

			// Mock streaming with multiple delta calls
			mockStreamAluFeedback.mockImplementation(async (_params, callbacks) => {
				callbacks.onDelta?.("First ");
				callbacks.onDelta?.("second ");
				callbacks.onDelta?.("third.");
				callbacks.onComplete?.("First second third.");
			});

			const job = {
				name: "llm-queue",
				data: {
					query: "aluFeedback" as const,
					answerId: answer.id,
					userId: user.id,
					timestamp: Date.now(),
				},
			};

			await handleJob(job);

			// Verify publish was called for each delta AND the final complete
			// 3 deltas + 1 complete = 4 calls (but onComplete is async so might be 3)
			expect(mockPublishAluFeedbackUpdate.mock.calls.length).toBeGreaterThanOrEqual(3);

			// Verify progressive feedback accumulation in publish calls
			const calls = mockPublishAluFeedbackUpdate.mock.calls;
			expect(calls[0][0]).toMatchObject({
				answerId: answer.id,
				feedback: "First ",
				isComplete: false,
			});
			expect(calls[1][0]).toMatchObject({
				answerId: answer.id,
				feedback: "First second ",
				isComplete: false,
			});
			expect(calls[2][0]).toMatchObject({
				answerId: answer.id,
				feedback: "First second third.",
				isComplete: false,
			});
		});

		it("should handle streaming error callback gracefully", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id, {
				scenario: "Error test scenario",
			});
			const question = await createTestAluQuestion(alu.id, {
				num: 1,
				text: "Error test question?",
				options: ["A", "B", "C", "D"],
				correctOption: 0,
			});
			const session = await createTestAluSession(alu.id, user.id);
			const answer = await createTestAluAnswer(session.id, question.id, {
				selectedOption: 1,
				isCorrect: false,
				confidence: 4,
			});

			// Mock streaming that calls error callback
			mockStreamAluFeedback.mockImplementation(async (_params, callbacks) => {
				callbacks.onDelta?.("Partial feedback before ");
				callbacks.onError?.(new Error("LLM streaming failed"));
			});

			const job = {
				name: "llm-queue",
				data: {
					query: "aluFeedback" as const,
					answerId: answer.id,
					userId: user.id,
					timestamp: Date.now(),
				},
			};

			// Should not throw - error is handled via callback
			await expect(handleJob(job)).resolves.not.toThrow();

			// Verify partial feedback was published before error
			expect(mockPublishAluFeedbackUpdate).toHaveBeenCalledWith(
				expect.objectContaining({
					answerId: answer.id,
					feedback: "Partial feedback before ",
					isComplete: false,
				}),
			);
		});

		it("should update database with feedback on streaming complete", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id, {
				scenario: "DB update test scenario",
			});
			const question = await createTestAluQuestion(alu.id, {
				num: 1,
				text: "DB update question?",
				options: ["A", "B", "C", "D"],
				correctOption: 0,
			});
			const session = await createTestAluSession(alu.id, user.id);
			const answer = await createTestAluAnswer(session.id, question.id, {
				selectedOption: 3,
				isCorrect: false,
				confidence: 2,
			});

			const expectedFeedback = "Complete feedback text for database storage.";

			// Mock streaming with complete callback
			mockStreamAluFeedback.mockImplementation(async (_params, callbacks) => {
				callbacks.onDelta?.("Complete feedback text ");
				callbacks.onDelta?.("for database storage.");
				callbacks.onComplete?.(expectedFeedback);
			});

			const job = {
				name: "llm-queue",
				data: {
					query: "aluFeedback" as const,
					answerId: answer.id,
					userId: user.id,
					timestamp: Date.now(),
				},
			};

			await handleJob(job);

			// Wait for async onComplete to finish
			await new Promise((resolve) => setTimeout(resolve, 100));

			// Verify database was updated with feedback
			const updatedAnswer = await testDb
				.selectFrom("aluAnswers")
				.select(["feedback", "isComplete"])
				.where("id", "=", answer.id)
				.executeTakeFirst();

			expect(updatedAnswer?.feedback).toBe(expectedFeedback);
			expect(updatedAnswer?.isComplete).toBe(true);
		});
	});

	describe("handleAluFlashcardsJob", () => {
		it("should generate flashcards for ALU", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			await createTestAluSession(alu.id, user.id, {
				completedAt: new Date(),
			});

			const timestamp = Date.now();

			const job = {
				name: "llm-queue",
				data: {
					query: "aluFlashcards" as const,
					aluId: alu.id,
					userId: user.id,
					timestamp,
				},
			};

			await handleJob(job);

			// Verify flashcard generation was called
			expect(mockGenerateFlashcardsForAlu).toHaveBeenCalledWith(
				alu.id,
				user.id,
			);
		});

		it("should skip flashcard generation if newer session exists", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);

			// Create a session with an older completedAt
			const oldTimestamp = Date.now() - 10000;
			const session = await createTestAluSession(alu.id, user.id, {
				completedAt: new Date(oldTimestamp),
			});

			// Update the session to have a newer completedAt (simulates newer completion)
			const newerTimestamp = Date.now();
			await testDb
				.updateTable("aluSessions")
				.set({ completedAt: new Date(newerTimestamp) })
				.where("id", "=", session.id)
				.execute();

			const job = {
				name: "llm-queue",
				data: {
					query: "aluFlashcards" as const,
					aluId: alu.id,
					userId: user.id,
					timestamp: oldTimestamp, // Job created before session was completed at newerTimestamp
				},
			};

			await handleJob(job);

			// Should not generate flashcards because session's completedAt is newer than job timestamp
			expect(mockGenerateFlashcardsForAlu).not.toHaveBeenCalled();
		});
	});

	describe("handleJob - ALU job routing", () => {
		it("should route aluFeedback jobs correctly", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const question = await createTestAluQuestion(alu.id, { num: 1 });
			const session = await createTestAluSession(alu.id, user.id);
			const answer = await createTestAluAnswer(session.id, question.id, {
				isCorrect: true,
			});

			const job = {
				name: "llm-queue",
				data: {
					query: "aluFeedback" as const,
					answerId: answer.id,
					userId: user.id,
					timestamp: Date.now(),
				},
			};

			// Should not throw
			await expect(handleJob(job)).resolves.not.toThrow();
		});

		it("should route aluFlashcards jobs correctly", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);

			const job = {
				name: "llm-queue",
				data: {
					query: "aluFlashcards" as const,
					aluId: alu.id,
					userId: user.id,
					timestamp: Date.now(),
				},
			};

			// Should not throw
			await expect(handleJob(job)).resolves.not.toThrow();
		});

		it("should throw error for invalid job data", async () => {
			const invalidJob = {
				name: "llm-queue",
				data: {
					query: "unknown",
					someData: "value",
					timestamp: Date.now(),
				},
			};
			await expect(handleJob(invalidJob)).rejects.toThrow();
		});
	});
});
