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
import { mockLatitudeSuccess } from "../../mocks/latitude";

const mockGenerateFlashcardsForUser = vi.fn();
vi.mock("../../../src/trpc/chapters", () => ({
	generateFlashcardsForUser: mockGenerateFlashcardsForUser,
}));

const { queryFlashcards, handleJob } = await import(
	"../../../src/workers/llmQueueWorker"
);

describe("LLM Queue Worker - Flashcard Jobs", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();

		// Mock the Latitude API response for get-questions prompt
		mockLatitudeSuccess({
			response: {
				streamType: "object",
				object: {
					lesson: "This is a test lesson about the learning objective.",
					shortAnswerQuestion: {
						text: "What is the main concept of this learning objective?",
					},
					multipleChoiceQuestions: [
						{
							text: "Which of the following best describes this concept?",
							options: ["Option A", "Option B", "Option C", "Option D"],
							correctOption: 0,
						},
					],
				},
			},
		});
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

		it("should handle lessons jobs (existing functionality)", async () => {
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
		it("should work alongside existing lesson jobs", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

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
			await expect(handleJob(flashcardJob)).resolves.not.toThrow();
			await expect(handleJob(lessonJob)).resolves.not.toThrow();
			expect(mockGenerateFlashcardsForUser).toHaveBeenCalledWith(
				title.id,
				chapter.id,
				user.id,
			);
		});
	});
});
