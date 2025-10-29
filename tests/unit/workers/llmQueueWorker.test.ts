import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createFeedbackJob,
	createFlashcardsJob,
	createLessonsJob,
} from "../../../src/workers/jobTypes";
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
const mockCalculateScore = vi.fn();
vi.mock("../../../src/lib/openai/calculateScore", () => ({
	default: mockCalculateScore,
}));
const mockGeneratePersonalizedLesson = vi.fn();
vi.mock("../../../src/lib/openai/generatePersonalizedLesson", () => ({
	default: mockGeneratePersonalizedLesson,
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
		mockCalculateScore.mockResolvedValue(undefined);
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
				gradedAt: futureDate,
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
			expect(mockCalculateScore).toHaveBeenCalledWith(
				{ userId: user.id },
				evaluation.id,
			);
			expect(mockQueueEvaluationLessonJob).toHaveBeenCalledWith(
				evaluation.id,
				user.id,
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

		it("should always queue lesson generation for re-study", async () => {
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

			expect(mockQueueEvaluationLessonJob).toHaveBeenCalledWith(
				evaluation.id,
				user.id,
			);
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

			// Should still process feedback and calculate score
			expect(mockGetAnswerFeedback).toHaveBeenCalledWith(1);
			expect(mockCalculateScore).toHaveBeenCalledWith(
				{ userId: user.id },
				evaluation.id,
			);

			// Should still queue lesson generation
			expect(mockQueueEvaluationLessonJob).toHaveBeenCalledWith(
				evaluation.id,
				user.id,
			);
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

		it("should handle lessons jobs with new types", async () => {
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

			const job = createLessonsJob({
				loId: lo.id,
				userId: user.id,
			});

			await handleJob({ name: "llm-queue", data: job });

			expect(mockGenerateQuestions).toHaveBeenCalledWith(lo.id, user.id);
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
				score: 85,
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
			expect(mockCalculateScore).toHaveBeenCalledWith(
				{ userId: user.id },
				evaluation.id,
			);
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

	describe("Integration with new job types", () => {
		it("should work with all job types using proper validation", async () => {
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
			mockCalculateScore.mockResolvedValue(undefined);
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

			const flashcardJob = createFlashcardsJob({
				chapterId: chapter.id,
				titleId: title.id,
				userId: user.id,
			});
			const lessonJob = createLessonsJob({
				loId: lo.id,
				userId: user.id,
			});
			const feedbackJob = createFeedbackJob({
				evalId: evaluation.id,
				answerIds: [1, 2],
				userId: user.id,
			});

			await expect(
				handleJob({ name: "llm-queue", data: flashcardJob }),
			).resolves.not.toThrow();
			await expect(
				handleJob({ name: "llm-queue", data: lessonJob }),
			).resolves.not.toThrow();
			await expect(
				handleJob({ name: "llm-queue", data: feedbackJob }),
			).resolves.not.toThrow();

			expect(mockGenerateFlashcardsForUser).toHaveBeenCalledWith(
				title.id,
				chapter.id,
				user.id,
			);
			expect(mockGenerateQuestions).toHaveBeenCalledWith(lo.id, user.id);
			expect(mockGetAnswerFeedback).toHaveBeenCalledTimes(2);
			expect(mockCalculateScore).toHaveBeenCalledWith(
				{ userId: user.id },
				evaluation.id,
			);
		});
	});
});
