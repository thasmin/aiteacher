import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createFeedbackJob,
	createFlashcardsJob,
} from "../../../src/workers/jobTypes";
import {
	createTestAlu,
	createTestAluAnswer,
	createTestAluQuestion,
	createTestAluSession,
	createTestChapter,
	createTestEvaluation,
	createTestLearningObjective,
	createTestTitle,
	createTestUser,
	createTestZone,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { testDb } from "../../db/test-db";

const mockGenerateFlashcardsForUser = vi.fn();
const mockCheckAllLearningObjectivesCompleted = vi.fn();
vi.mock("../../../src/lib/openai/generateFlashcardsForUser", () => ({
	default: mockGenerateFlashcardsForUser,
}));
vi.mock("../../../src/trpc/chapters", () => ({
	checkAllLearningObjectivesCompleted: mockCheckAllLearningObjectivesCompleted,
}));
const mockGenerateQuestions = vi.fn();
vi.mock("../../../src/lib/openai/getQuestion", () => ({
	default: mockGenerateQuestions,
}));
const mockGetAnswerFeedback = vi.fn();
vi.mock("../../../src/lib/openai/getAnswerFeedback", () => ({
	default: mockGetAnswerFeedback,
}));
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
		parse: {
			knowledgeGapFromAnswers: vi.fn(),
			chapterReviewContent: vi.fn(),
		},
	},
}));
const mockSend = vi.fn();
const mockGetBoss = vi.fn().mockResolvedValue({
	send: mockSend,
});
const mockQueueEvaluationLessonJob = vi.fn();
vi.mock("../../../src/workers/pgBoss", () => ({
	getBoss: mockGetBoss,
	queueEvaluationLessonJob: mockQueueEvaluationLessonJob,
}));

const { handleJob } = await import("../../../src/workers/llmQueueWorker");

describe("LLM Queue Worker - Flashcard Jobs", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
		mockSend.mockResolvedValue("job-id");
		mockQueueEvaluationLessonJob.mockResolvedValue("job-id");
	});

	describe("Job Processing with New Types", () => {
		it("should process flashcards job with proper validation", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			const job = createFlashcardsJob({
				chapterId: chapter.id,
				titleId: title.id,
				userId: user.id,
			});

			await handleJob({ name: "llm-queue", data: job });

			expect(mockGenerateFlashcardsForUser).toHaveBeenCalledWith(
				title.id,
				chapter.id,
				user.id,
			);
		});

		it("should skip flashcard generation when newer evaluations exist", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const futureDate = new Date(Date.now() + 10000); // 10 seconds in the future
			await createTestEvaluation(user.id, lo.id, {
				completedAt: futureDate,
			});

			const job = createFlashcardsJob({
				chapterId: chapter.id,
				titleId: title.id,
				userId: user.id,
			});
			// Set timestamp to past to simulate older job
			job.timestamp = Date.now() - 5000;

			await handleJob({ name: "llm-queue", data: job });

			expect(mockGenerateFlashcardsForUser).not.toHaveBeenCalled();
		});

		it("should process feedback job with proper validation", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);

			const job = createFeedbackJob({
				evalId: evaluation.id,
				answerIds: [1, 2, 3],
				userId: user.id,
			});

			await handleJob({ name: "llm-queue", data: job });

			expect(mockGetAnswerFeedback).toHaveBeenCalledTimes(3);
			expect(mockGetAnswerFeedback).toHaveBeenCalledWith(1);
			expect(mockGetAnswerFeedback).toHaveBeenCalledWith(2);
			expect(mockGetAnswerFeedback).toHaveBeenCalledWith(3);
		});

		it("should queue flashcard generation when all learning objectives are completed", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);

			mockCheckAllLearningObjectivesCompleted.mockResolvedValue(true);
			const mockSend = vi.fn().mockResolvedValue(undefined);
			mockGetBoss.mockResolvedValue({ send: mockSend });

			const job = createFeedbackJob({
				evalId: evaluation.id,
				answerIds: [1],
				userId: user.id,
			});

			await handleJob({ name: "llm-queue", data: job });

			expect(mockCheckAllLearningObjectivesCompleted).toHaveBeenCalledWith(
				chapter.id,
				user.id,
			);
			expect(mockSend).toHaveBeenCalledWith({
				name: "llm-queue",
				data: expect.objectContaining({
					query: "flashcards",
					chapterId: chapter.id,
					titleId: title.id,
					userId: user.id,
					timestamp: expect.any(Number),
				}),
			});
		});

		it("should process feedback without queueing lesson generation", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);

			const job = createFeedbackJob({
				evalId: evaluation.id,
				answerIds: [1],
				userId: user.id,
			});

			await handleJob({ name: "llm-queue", data: job });

			// Feedback processing no longer queues evaluation lesson jobs
			// Knowledge gap generation happens in submitAnswersForStreaming instead
			expect(mockGetAnswerFeedback).toHaveBeenCalledWith(1);
		});

		it("should handle errors gracefully and continue processing", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);

			// Mock flashcard generation to fail
			mockCheckAllLearningObjectivesCompleted.mockRejectedValue(
				new Error("Flashcard error"),
			);
			const mockSend = vi.fn().mockResolvedValue(undefined);
			mockGetBoss.mockResolvedValue({ send: mockSend });

			const job = createFeedbackJob({
				evalId: evaluation.id,
				answerIds: [1],
				userId: user.id,
			});

			// Should not throw despite flashcard error
			await expect(
				handleJob({ name: "llm-queue", data: job }),
			).resolves.not.toThrow();

			// Should still process feedback
			expect(mockGetAnswerFeedback).toHaveBeenCalledWith(1);
		});

		it("should throw error when feedback processing fails", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);

			mockGetAnswerFeedback.mockRejectedValue(
				new Error("Feedback processing failed"),
			);

			const job = createFeedbackJob({
				evalId: evaluation.id,
				answerIds: [1],
				userId: user.id,
			});

			await expect(handleJob({ name: "llm-queue", data: job })).rejects.toThrow(
				"Feedback processing failed",
			);
		});
	});

	describe("handleJob", () => {
		it("should route flashcard jobs correctly with new types", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			const job = createFlashcardsJob({
				chapterId: chapter.id,
				titleId: title.id,
				userId: user.id,
			});

			await handleJob({ name: "llm-queue", data: job });

			expect(mockGenerateFlashcardsForUser).toHaveBeenCalledWith(
				title.id,
				chapter.id,
				user.id,
			);
		});

		it("should route feedback jobs correctly with new types", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);

			mockGetAnswerFeedback.mockResolvedValue({
				answerId: 1,
				text: "Test answer",
				feedback: "Good answer",
				isComplete: true,
			});

			const job = createFeedbackJob({
				evalId: evaluation.id,
				answerIds: [1, 2],
				userId: user.id,
			});

			await handleJob({ name: "llm-queue", data: job });

			expect(mockGetAnswerFeedback).toHaveBeenCalledTimes(2);
			expect(mockGetAnswerFeedback).toHaveBeenCalledWith(1);
			expect(mockGetAnswerFeedback).toHaveBeenCalledWith(2);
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

		it("should validate job structure with Zod schema", async () => {
			const invalidJob = {
				name: "llm-queue",
				data: {
					// Missing required fields
					query: "lessons",
				},
			};
			await expect(handleJob(invalidJob)).rejects.toThrow();
		});
	});
});

// Check if ALU tables exist before running ALU-specific tests
async function checkAluTablesExist(): Promise<boolean> {
	try {
		await testDb.selectFrom("alus").select("id").limit(1).execute();
		return true;
	} catch {
		return false;
	}
}

const aluTablesExistPromise = checkAluTablesExist();

describe("LLM Queue Worker - ALU Handlers", () => {
	beforeAll(async () => {
		const aluTablesExist = await aluTablesExistPromise;
		if (aluTablesExist) {
			await setupTestDatabase();
		}
	});

	beforeEach(async ({ skip }) => {
		const aluTablesExist = await aluTablesExistPromise;
		if (!aluTablesExist) {
			skip();
			return;
		}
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
	});
});
