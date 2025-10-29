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

// Mock the actual implementations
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

// Mock PgBoss to capture queued jobs
const mockSend = vi.fn();
const mockGetBoss = vi.fn().mockResolvedValue({
	send: mockSend,
});

// Mock the queue functions to actually call getBoss and send
vi.mock("../../../src/workers/pgBoss", () => ({
	getBoss: mockGetBoss,
	queueLessonsJob: vi
		.fn()
		.mockImplementation(async (loId: number, userId: string) => {
			const boss = await mockGetBoss();
			return boss.send({
				name: "llm-queue",
				data: {
					query: "lessons",
					loId,
					userId,
					timestamp: Date.now(),
				},
			});
		}),
	queueFlashcardsJob: vi
		.fn()
		.mockImplementation(
			async (chapterId: number, titleId: number, userId: string) => {
				const boss = await mockGetBoss();
				return boss.send({
					name: "llm-queue",
					data: {
						query: "flashcards",
						chapterId,
						titleId,
						userId,
						timestamp: Date.now(),
					},
				});
			},
		),
	queueFeedbackJob: vi
		.fn()
		.mockImplementation(
			async (evalId: number, answerIds: number[], userId: string) => {
				const boss = await mockGetBoss();
				return boss.send({
					name: "llm-queue",
					data: {
						query: "feedback",
						evalId,
						answerIds,
						userId,
						timestamp: Date.now(),
					},
				});
			},
		),
	queueEvaluationLessonJob: vi
		.fn()
		.mockImplementation(async (evalId: number, userId: string) => {
			const boss = await mockGetBoss();
			return boss.send({
				name: "llm-queue",
				data: {
					query: "evaluation-lesson",
					evalId,
					userId,
					timestamp: Date.now(),
				},
			});
		}),
}));

// Import the functions we want to test
const { queueLessonsJob, queueFlashcardsJob, queueFeedbackJob } = await import(
	"../../../src/workers/pgBoss"
);

const { handleJob } = await import("../../../src/workers/llmQueueWorker");

describe("Queue Integration Tests", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
		mockSend.mockResolvedValue("job-id-123");
		mockCalculateScore.mockResolvedValue(undefined);
	});

	describe("End-to-End Job Processing", () => {
		it("should queue and process lessons job correctly", async () => {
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

			// Step 1: Queue the job
			await queueLessonsJob(lo.id, user.id);

			// Verify the job was queued with correct structure
			expect(mockSend).toHaveBeenCalledWith({
				name: "llm-queue",
				data: {
					query: "lessons",
					loId: lo.id,
					userId: user.id,
					timestamp: expect.any(Number),
				},
			});

			// Step 2: Extract the queued job and process it
			const queuedJob = mockSend.mock.calls[0][0];
			await handleJob(queuedJob);

			// Verify the job was processed correctly
			expect(mockGenerateQuestions).toHaveBeenCalledWith(lo.id, user.id);
		});

		it("should queue and process flashcards job correctly", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			// Step 1: Queue the job
			await queueFlashcardsJob(chapter.id, title.id, user.id);

			// Verify the job was queued with correct structure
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

			// Step 2: Extract the queued job and process it
			const queuedJob = mockSend.mock.calls[0][0];
			await handleJob(queuedJob);

			// Verify the job was processed correctly
			expect(mockGenerateFlashcardsForUser).toHaveBeenCalledWith(
				title.id,
				chapter.id,
				user.id,
			);
		});

		it("should queue and process feedback job correctly", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);

			const answerIds = [1, 2, 3];

			// Step 1: Queue the job
			await queueFeedbackJob(evaluation.id, answerIds, user.id);

			// Verify the job was queued with correct structure
			expect(mockSend).toHaveBeenCalledWith({
				name: "llm-queue",
				data: {
					query: "feedback",
					evalId: evaluation.id,
					answerIds,
					userId: user.id,
					timestamp: expect.any(Number),
				},
			});

			// Step 2: Extract the queued job and process it
			const queuedJob = mockSend.mock.calls[0][0];
			await handleJob(queuedJob);

			// Verify the job was processed correctly
			expect(mockGetAnswerFeedback).toHaveBeenCalledTimes(3);
			expect(mockGetAnswerFeedback).toHaveBeenCalledWith(1);
			expect(mockGetAnswerFeedback).toHaveBeenCalledWith(2);
			expect(mockGetAnswerFeedback).toHaveBeenCalledWith(3);
			expect(mockCalculateScore).toHaveBeenCalledWith(
				{ userId: user.id },
				evaluation.id,
			);
		});

		it("should handle feedback job that triggers follow-up jobs", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);

			// Mock that all learning objectives are completed to trigger flashcard generation
			mockCheckAllLearningObjectivesCompleted.mockResolvedValue(true);

			// Step 1: Queue the feedback job
			await queueFeedbackJob(evaluation.id, [1], user.id);

			// Step 2: Process the feedback job
			const queuedJob = mockSend.mock.calls[0][0];
			vi.clearAllMocks(); // Clear the initial queue call
			mockSend.mockResolvedValue("follow-up-job-id");

			await handleJob(queuedJob);

			// Verify feedback processing happened
			expect(mockGetAnswerFeedback).toHaveBeenCalledWith(1);
			expect(mockCalculateScore).toHaveBeenCalledWith(
				{ userId: user.id },
				evaluation.id,
			);

			// Verify follow-up jobs were queued
			expect(mockSend).toHaveBeenCalledTimes(2); // flashcards + evaluation-lesson

			// Check flashcard job was queued
			const flashcardCall = mockSend.mock.calls.find(
				(call) => call[0].data.query === "flashcards",
			);
			expect(flashcardCall).toBeDefined();
			if (flashcardCall) {
				expect(flashcardCall[0]).toEqual({
					name: "llm-queue",
					data: expect.objectContaining({
						query: "flashcards",
						chapterId: chapter.id,
						titleId: title.id,
						userId: user.id,
						timestamp: expect.any(Number),
					}),
				});
			}

			// Check evaluation lesson job was queued
			const lessonCall = mockSend.mock.calls.find(
				(call) => call[0].data.query === "evaluation-lesson",
			);
			expect(lessonCall).toBeDefined();
			if (lessonCall) {
				expect(lessonCall[0]).toEqual({
					name: "llm-queue",
					data: expect.objectContaining({
						query: "evaluation-lesson",
						evalId: evaluation.id,
						userId: user.id,
						timestamp: expect.any(Number),
					}),
				});
			}
		});

		it("should maintain job data integrity through queue and processing", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);

			const testCases = [
				{
					name: "lessons",
					queueFn: () => queueLessonsJob(lo.id, user.id),
					expectedData: { loId: lo.id, userId: user.id },
				},
				{
					name: "flashcards",
					queueFn: () => queueFlashcardsJob(chapter.id, title.id, user.id),
					expectedData: {
						chapterId: chapter.id,
						titleId: title.id,
						userId: user.id,
					},
				},
				{
					name: "feedback",
					queueFn: () => queueFeedbackJob(evaluation.id, [1, 2], user.id),
					expectedData: {
						evalId: evaluation.id,
						answerIds: [1, 2],
						userId: user.id,
					},
				},
			];

			for (const testCase of testCases) {
				vi.clearAllMocks();

				// Queue the job
				await testCase.queueFn();

				// Extract queued job
				const queuedJob = mockSend.mock.calls[0][0];

				// Verify structure
				expect(queuedJob.data).toEqual({
					query: testCase.name,
					...testCase.expectedData,
					timestamp: expect.any(Number),
				});

				// Verify the job can be processed without errors
				await expect(handleJob(queuedJob)).resolves.not.toThrow();
			}
		});

		it("should handle job processing errors gracefully", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			// Mock an error in flashcard generation
			mockGenerateFlashcardsForUser.mockRejectedValueOnce(
				new Error("Flashcard generation failed"),
			);

			// Queue the job
			await queueFlashcardsJob(chapter.id, title.id, user.id);

			// Process the job
			const queuedJob = mockSend.mock.calls[0][0];

			// Should throw the error from the processing function
			await expect(handleJob(queuedJob)).rejects.toThrow(
				"Flashcard generation failed",
			);
		});

		it("should validate job data when processing queued jobs", async () => {
			// Queue a job with valid data
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			await queueFlashcardsJob(chapter.id, title.id, user.id);
			const validJob = mockSend.mock.calls[0][0];

			// Corrupt the job data
			const corruptedJob = {
				...validJob,
				data: {
					...validJob.data,
					chapterId: "invalid", // Should be number
				},
			};

			// Processing should fail validation
			await expect(handleJob(corruptedJob)).rejects.toThrow();
		});
	});

	describe("Job Data Consistency", () => {
		it("should maintain consistent timestamp format", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const before = Date.now();
			await queueLessonsJob(lo.id, user.id);
			const after = Date.now();

			const queuedJob = mockSend.mock.calls[0][0];
			expect(queuedJob.data.timestamp).toBeGreaterThanOrEqual(before);
			expect(queuedJob.data.timestamp).toBeLessThanOrEqual(after);
			expect(typeof queuedJob.data.timestamp).toBe("number");
		});

		it("should preserve all required fields through queue and process cycle", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);

			const answerIds = [10, 20, 30];
			await queueFeedbackJob(evaluation.id, answerIds, user.id);

			const queuedJob = mockSend.mock.calls[0][0];

			// Verify all fields are present and correct
			expect(queuedJob.data).toEqual({
				query: "feedback",
				evalId: evaluation.id,
				answerIds: answerIds,
				userId: user.id,
				timestamp: expect.any(Number),
			});

			// Verify the job processes without data loss
			await handleJob(queuedJob);

			// Check that the original answerIds array was preserved
			expect(mockGetAnswerFeedback).toHaveBeenCalledTimes(3);
			expect(mockGetAnswerFeedback).toHaveBeenCalledWith(10);
			expect(mockGetAnswerFeedback).toHaveBeenCalledWith(20);
			expect(mockGetAnswerFeedback).toHaveBeenCalledWith(30);
		});
	});
});
