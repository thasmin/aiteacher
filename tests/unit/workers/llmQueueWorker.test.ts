import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createTestChapter,
	createTestEvaluation,
	createTestLearningObjective,
	createTestTitle,
	createTestUser,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { testDb } from "../../db/test-db";

const mockGenerateFlashcardsForUser = vi.fn();
const mockCheckAllLearningObjectivesCompleted = vi.fn();
vi.mock("../../../src/trpc/chapters", () => ({
	generateFlashcardsForUser: mockGenerateFlashcardsForUser,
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
const mockCompleteEvaluation = vi.fn();
vi.mock("../../../src/lib/openai/createEvaluation", () => ({
	default: mockCompleteEvaluation,
}));
const mockGetBoss = vi.fn();
vi.mock("../../../src/workers/pgBoss", () => ({
	getBoss: mockGetBoss,
}));

const { queryFlashcards, queryFeedback, handleJob } = await import(
	"../../../src/workers/llmQueueWorker"
);

describe("LLM Queue Worker - Flashcard Jobs", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("queryFlashcards", () => {
		it("should generate flashcards when conditions are met", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			const job = {
				data: {
					chapterId: chapter.id,
					titleId: title.id,
					userId: user.id,
					timestamp: Date.now(),
				},
			};
			await queryFlashcards(job);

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
				gradedAt: futureDate,
			});

			const job = {
				data: {
					chapterId: chapter.id,
					titleId: title.id,
					userId: user.id,
					timestamp: Date.now() - 5000, // 5 seconds ago
				},
			};
			await queryFlashcards(job);

			expect(mockGenerateFlashcardsForUser).not.toHaveBeenCalled();
		});

		it("should validate job data structure", async () => {
			const invalidJob = {
				data: {
					chapterId: "invalid", // Should be number
					titleId: 1,
					userId: "user-id",
					timestamp: Date.now(),
				},
			};
			await expect(queryFlashcards(invalidJob)).rejects.toThrow();
		});

		it("should handle missing required fields", async () => {
			const incompleteJob = {
				data: {
					chapterId: 1,
					// Missing titleId, userId, timestamp
				},
			};
			await expect(queryFlashcards(incompleteJob)).rejects.toThrow();
		});
	});

	describe("queryFeedback", () => {
		it("should process feedback for all answer IDs", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);

			const job = {
				data: {
					evalId: evaluation.id,
					answerIds: [1, 2, 3],
					userId: user.id,
					timestamp: Date.now(),
				},
			};

			await queryFeedback(job);

			expect(mockGetAnswerFeedback).toHaveBeenCalledTimes(3);
			expect(mockGetAnswerFeedback).toHaveBeenCalledWith(1);
			expect(mockGetAnswerFeedback).toHaveBeenCalledWith(2);
			expect(mockGetAnswerFeedback).toHaveBeenCalledWith(3);
			expect(mockCompleteEvaluation).toHaveBeenCalledWith(
				{ userId: user.id },
				evaluation.id,
			);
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

			const job = {
				data: {
					evalId: evaluation.id,
					answerIds: [1],
					userId: user.id,
					timestamp: Date.now(),
				},
			};

			await queryFeedback(job);

			expect(mockCheckAllLearningObjectivesCompleted).toHaveBeenCalledWith(
				chapter.id,
				user.id,
			);
			expect(mockSend).toHaveBeenCalledWith({
				name: "llm-queue",
				data: {
					query: "flashcards",
					chapterId: chapter.id,
					titleId: title.id,
					userId: user.id,
					timestamp: expect.any(Number),
				},
			});
		});

		it("should not queue flashcard generation when learning objectives are not all completed", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);

			mockCheckAllLearningObjectivesCompleted.mockResolvedValue(false);
			const mockSend = vi.fn().mockResolvedValue(undefined);
			mockGetBoss.mockResolvedValue({ send: mockSend });

			const job = {
				data: {
					evalId: evaluation.id,
					answerIds: [1],
					userId: user.id,
					timestamp: Date.now(),
				},
			};

			await queryFeedback(job);

			expect(mockCheckAllLearningObjectivesCompleted).toHaveBeenCalledWith(
				chapter.id,
				user.id,
			);
			expect(mockSend).not.toHaveBeenCalledWith(
				expect.objectContaining({
					data: expect.objectContaining({ query: "flashcards" }),
				}),
			);
		});

		it("should always queue lesson generation for re-study", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);

			const mockSend = vi.fn().mockResolvedValue(undefined);
			mockGetBoss.mockResolvedValue({ send: mockSend });

			const job = {
				data: {
					evalId: evaluation.id,
					answerIds: [1],
					userId: user.id,
					timestamp: Date.now(),
				},
			};

			await queryFeedback(job);

			expect(mockSend).toHaveBeenCalledWith({
				name: "llm-queue",
				data: {
					query: "lessons",
					loId: lo.id,
					userId: user.id,
					timestamp: expect.any(Number),
				},
			});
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

			const job = {
				data: {
					evalId: evaluation.id,
					answerIds: [1],
					userId: user.id,
					timestamp: Date.now(),
				},
			};

			// Should not throw despite flashcard error
			await expect(queryFeedback(job)).resolves.not.toThrow();

			// Should still process feedback and create evaluation
			expect(mockGetAnswerFeedback).toHaveBeenCalledWith(1);
			expect(mockCompleteEvaluation).toHaveBeenCalledWith(
				{ userId: user.id },
				evaluation.id,
			);

			// Should still queue lesson generation
			expect(mockSend).toHaveBeenCalledWith({
				name: "llm-queue",
				data: {
					query: "lessons",
					loId: lo.id,
					userId: user.id,
					timestamp: expect.any(Number),
				},
			});
		});

		it("should validate job data structure", async () => {
			const invalidJob = {
				data: {
					evalId: "invalid", // Should be number
					answerIds: [1, 2],
					userId: "user-id",
					timestamp: Date.now(),
				},
			};
			await expect(queryFeedback(invalidJob)).rejects.toThrow();
		});

		it("should handle missing required fields", async () => {
			const incompleteJob = {
				data: {
					evalId: 1,
					// Missing answerIds, userId, timestamp
				},
			};
			await expect(queryFeedback(incompleteJob)).rejects.toThrow();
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

			const job = {
				data: {
					evalId: evaluation.id,
					answerIds: [1],
					userId: user.id,
					timestamp: Date.now(),
				},
			};

			await expect(queryFeedback(job)).rejects.toThrow(
				"Feedback processing failed",
			);
		});
	});

	describe("handleJob", () => {
		it("should route flashcard jobs to queryFlashcards", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			const job = {
				data: {
					query: "flashcards",
					chapterId: chapter.id,
					titleId: title.id,
					userId: user.id,
					timestamp: Date.now(),
				},
			};
			await handleJob(job);

			expect(mockGenerateFlashcardsForUser).toHaveBeenCalledWith(
				title.id,
				chapter.id,
				user.id,
			);
		});

		it("should handle lessons jobs", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			// Create a chapter assessment that the generateQuestions function expects
			await testDb
				.insertInto("chapterAssessments")
				.values({
					chapterId: chapter.id,
					userId: user.id,
					answer: "Test chapter assessment answer",
					score: 75,
				})
				.execute();

			const job = {
				data: {
					query: "lessons",
					loId: lo.id,
					userId: user.id,
					timestamp: Date.now(),
				},
			};
			await handleJob(job);

			expect(mockGenerateFlashcardsForUser).not.toHaveBeenCalled();
		});

		it("should route feedback jobs to queryFeedback", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);

			mockGetAnswerFeedback.mockResolvedValue({
				answerId: 1,
				text: "Test answer",
				score: 85,
				feedback: "Good answer",
				isComplete: true,
			});

			const job = {
				data: {
					query: "feedback",
					evalId: evaluation.id,
					answerIds: [1, 2],
					userId: user.id,
					timestamp: Date.now(),
				},
			};
			await handleJob(job);

			expect(mockGetAnswerFeedback).toHaveBeenCalledTimes(2);
			expect(mockGetAnswerFeedback).toHaveBeenCalledWith(1);
			expect(mockGetAnswerFeedback).toHaveBeenCalledWith(2);
			expect(mockCompleteEvaluation).toHaveBeenCalledWith(
				{ userId: user.id },
				evaluation.id,
			);
		});

		it("should throw error for unknown query types", async () => {
			const job = {
				data: {
					query: "unknown",
					someData: "value",
				},
			};
			await expect(handleJob(job)).rejects.toThrow();
		});

		it("should validate job structure", async () => {
			const invalidJob = {
				data: {
					// Missing query field
					chapterId: 1,
				},
			};
			await expect(handleJob(invalidJob)).rejects.toThrow();
		});
	});

	describe("Integration with existing system", () => {
		it("should work alongside existing lesson and feedback jobs", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);

			mockGetAnswerFeedback.mockResolvedValue({
				answerId: 1,
				text: "Test answer",
				score: 85,
				feedback: "Good answer",
				isComplete: true,
			});
			mockCompleteEvaluation.mockResolvedValue(undefined);
			mockCheckAllLearningObjectivesCompleted.mockResolvedValue(false);

			await testDb
				.insertInto("chapterAssessments")
				.values({
					chapterId: chapter.id,
					userId: user.id,
					answer: "Test chapter assessment answer",
					score: 75,
				})
				.execute();

			const flashcardJob = {
				data: {
					query: "flashcards",
					chapterId: chapter.id,
					titleId: title.id,
					userId: user.id,
					timestamp: Date.now(),
				},
			};
			const lessonJob = {
				data: {
					query: "lessons",
					loId: lo.id,
					userId: user.id,
					timestamp: Date.now(),
				},
			};
			const feedbackJob = {
				data: {
					query: "feedback",
					evalId: evaluation.id,
					answerIds: [1, 2],
					userId: user.id,
					timestamp: Date.now(),
				},
			};

			await expect(handleJob(flashcardJob)).resolves.not.toThrow();
			await expect(handleJob(lessonJob)).resolves.not.toThrow();
			await expect(handleJob(feedbackJob)).resolves.not.toThrow();

			expect(mockGenerateFlashcardsForUser).toHaveBeenCalledWith(
				title.id,
				chapter.id,
				user.id,
			);
			expect(mockGetAnswerFeedback).toHaveBeenCalledTimes(2);
			expect(mockCompleteEvaluation).toHaveBeenCalledWith(
				{ userId: user.id },
				evaluation.id,
			);
		});
	});
});
