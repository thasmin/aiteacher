import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createTestAnswer,
	createTestChapter,
	createTestEvaluation,
	createTestLearningObjective,
	createTestQuestion,
	createTestTitle,
	createTestUser,
} from "../../../db/helpers";
import { setupTestDatabase } from "../../../db/setup-test-db";
import { testDb } from "../../../db/test-db";

// Mock Redis functions
const mockPublishFeedbackUpdate = vi.fn();
vi.mock("../../../../src/lib/redis", () => ({
	publishFeedbackUpdate: mockPublishFeedbackUpdate,
}));

// Mock Bugsnag
const mockNotifyBugsnag = vi.fn();
vi.mock("../../../../postgres/utils", () => ({
	notifyBugsnag: mockNotifyBugsnag,
}));

// Mock Latitude
const mockLatitudeRun = vi.fn();
vi.mock("../../../../src/lib/openai/common", () => ({
	latitude: {
		prompts: {
			run: mockLatitudeRun,
		},
	},
}));

describe("getAnswerFeedback with Redis Streaming", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("Multiple Choice Questions", () => {
		it("should stream feedback updates for incorrect multiple choice answers", async () => {
			const { default: getAnswerFeedback } = await import(
				"../../../../src/lib/openai/getAnswerFeedback"
			);

			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);
			const question = await createTestQuestion(evaluation.id, {
				type: "multiple_choice",
				options: ["Option A", "Option B", "Option C", "Option D"],
				correctOption: 2,
			});
			const answer = await createTestAnswer(question.id, user.id, {
				selectedOption: 0,
				isCorrect: false,
			});

			// Mock streaming response
			mockLatitudeRun.mockImplementation(async (_prompt, options) => {
				// Return a Promise that resolves after all callbacks are executed
				return new Promise((resolve) => {
					// Simulate streaming events with minimal delays
					setTimeout(() => {
						options.onEvent({
							event: "provider-event",
							data: { type: "text-delta", textDelta: "This answer is " },
						});
					}, 10);

					setTimeout(() => {
						options.onEvent({
							event: "provider-event",
							data: { type: "text-delta", textDelta: "incorrect because..." },
						});
					}, 20);

					setTimeout(() => {
						options.onFinished({
							response: { text: "This answer is incorrect because..." },
						});
						resolve(undefined); // Resolve after onFinished is called
					}, 30);
				});
			});

			await getAnswerFeedback(answer.id);

			// Wait for async operations
			await new Promise((resolve) => setTimeout(resolve, 40));

			// Verify Redis publishing was called during streaming
			expect(mockPublishFeedbackUpdate).toHaveBeenCalledWith(
				`feedback:${evaluation.id}`,
				expect.objectContaining({
					evalId: evaluation.id,
					userId: user.id,
					answerId: answer.id,
					questionId: question.id,
					feedback: "This answer is ",
					score: 0,
					isComplete: false,
					isCorrect: false,
				}),
			);

			expect(mockPublishFeedbackUpdate).toHaveBeenCalledWith(
				`feedback:${evaluation.id}`,
				expect.objectContaining({
					evalId: evaluation.id,
					userId: user.id,
					answerId: answer.id,
					questionId: question.id,
					feedback: "This answer is incorrect because...",
					score: 0,
					isComplete: false,
					isCorrect: false,
				}),
			);

			// Verify final completion message
			expect(mockPublishFeedbackUpdate).toHaveBeenCalledWith(
				`feedback:${evaluation.id}`,
				expect.objectContaining({
					evalId: evaluation.id,
					userId: user.id,
					answerId: answer.id,
					questionId: question.id,
					feedback: "This answer is incorrect because...",
					score: 0,
					isComplete: true,
					isCorrect: false,
				}),
			);
		});

		it("should not stream feedback for correct multiple choice answers", async () => {
			const { default: getAnswerFeedback } = await import(
				"../../../../src/lib/openai/getAnswerFeedback"
			);

			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);
			const question = await createTestQuestion(evaluation.id, {
				type: "multiple_choice",
				options: ["Option A", "Option B", "Option C", "Option D"],
				correctOption: 2,
			});
			const answer = await createTestAnswer(question.id, user.id, {
				selectedOption: 2,
				isCorrect: true,
			});

			const result = await getAnswerFeedback(answer.id);

			expect(result.score).toBe(100);
			expect(result.feedback).toBe("");
			expect(mockLatitudeRun).not.toHaveBeenCalled();
			expect(mockPublishFeedbackUpdate).not.toHaveBeenCalled();
		});
	});

	describe("Short Answer Questions", () => {
		it("should stream feedback updates for short answer questions", async () => {
			const { default: getAnswerFeedback } = await import(
				"../../../../src/lib/openai/getAnswerFeedback"
			);

			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);
			const question = await createTestQuestion(evaluation.id, {
				type: "short_answer",
			});
			const answer = await createTestAnswer(question.id, user.id, {
				answerText: "This is a test answer",
			});

			// Mock streaming response with partial JSON
			mockLatitudeRun.mockImplementation(async (_prompt, options) => {
				// Return a Promise that resolves after all callbacks are executed
				return new Promise((resolve) => {
					// Simulate streaming JSON response with minimal delays
					setTimeout(() => {
						options.onEvent({
							event: "provider-event",
							data: {
								type: "text-delta",
								textDelta: '{"score": 85, "feedback": "Good',
							},
						});
					}, 10);

					setTimeout(() => {
						options.onEvent({
							event: "provider-event",
							data: {
								type: "text-delta",
								textDelta: " answer, but could be improved",
							},
						});
					}, 20);

					setTimeout(() => {
						options.onEvent({
							event: "provider-event",
							data: {
								type: "text-delta",
								textDelta: ' by adding more details."}',
							},
						});
					}, 30);

					setTimeout(() => {
						options.onFinished();
						resolve(undefined); // Resolve after onFinished is called
					}, 40);
				});
			});

			await getAnswerFeedback(answer.id);

			// Wait for async operations
			await new Promise((resolve) => setTimeout(resolve, 50));

			// Verify Redis publishing during streaming
			expect(mockPublishFeedbackUpdate).toHaveBeenCalledWith(
				`feedback:${evaluation.id}`,
				expect.objectContaining({
					evalId: evaluation.id,
					userId: user.id,
					answerId: answer.id,
					questionId: question.id,
					feedback:
						"Good answer, but could be improved by adding more details.",
					score: 85,
					isComplete: false,
					isCorrect: null,
				}),
			);

			// Verify final completion message
			expect(mockPublishFeedbackUpdate).toHaveBeenCalledWith(
				`feedback:${evaluation.id}`,
				expect.objectContaining({
					evalId: evaluation.id,
					userId: user.id,
					answerId: answer.id,
					questionId: question.id,
					feedback:
						"Good answer, but could be improved by adding more details.",
					score: 85,
					isComplete: true,
					isCorrect: null,
				}),
			);
		});

		it("should handle partial JSON parsing during streaming", async () => {
			const { default: getAnswerFeedback } = await import(
				"../../../../src/lib/openai/getAnswerFeedback"
			);

			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);
			const question = await createTestQuestion(evaluation.id, {
				type: "short_answer",
			});
			const answer = await createTestAnswer(question.id, user.id, {
				answerText: "This is a test answer",
			});

			mockLatitudeRun.mockImplementation(async (_prompt, options) => {
				// Return a Promise that resolves after all callbacks are executed
				return new Promise((resolve) => {
					// Simulate partial JSON that can't be parsed yet with minimal delays
					setTimeout(() => {
						options.onEvent({
							event: "provider-event",
							data: { type: "text-delta", textDelta: '{"feedback": "Partial' },
						});
					}, 10);

					setTimeout(() => {
						options.onEvent({
							event: "provider-event",
							data: { type: "text-delta", textDelta: " feedback text" },
						});
					}, 20);

					setTimeout(() => {
						options.onEvent({
							event: "provider-event",
							data: { type: "text-delta", textDelta: '", "score": 75}' },
						});
					}, 30);

					setTimeout(() => {
						options.onFinished();
						resolve(undefined); // Resolve after onFinished is called
					}, 40);
				});
			});

			await getAnswerFeedback(answer.id);

			// Wait for async operations
			await new Promise((resolve) => setTimeout(resolve, 50));

			// Should handle partial feedback extraction
			expect(mockPublishFeedbackUpdate).toHaveBeenCalledWith(
				`feedback:${evaluation.id}`,
				expect.objectContaining({
					feedback: "Partial",
					isComplete: false,
				}),
			);

			expect(mockPublishFeedbackUpdate).toHaveBeenCalledWith(
				`feedback:${evaluation.id}`,
				expect.objectContaining({
					feedback: "Partial feedback text",
					isComplete: false,
				}),
			);
		});
	});

	describe("Error Handling", () => {
		it("should handle Redis publishing errors during streaming", async () => {
			const { default: getAnswerFeedback } = await import(
				"../../../../src/lib/openai/getAnswerFeedback"
			);

			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);
			const question = await createTestQuestion(evaluation.id, {
				type: "multiple_choice",
				options: ["A", "B", "C", "D"],
				correctOption: 0,
			});
			// Create answer directly with all required fields
			const answer = await createTestAnswer(question.id, user.id, {
				selectedOption: 1,
				isCorrect: false,
			});

			// Mock Redis publishing to fail
			mockPublishFeedbackUpdate.mockRejectedValue(
				new Error("Redis connection failed"),
			);

			mockLatitudeRun.mockImplementation(async (_prompt, options) => {
				// Return a Promise that resolves after callbacks are executed
				return new Promise((resolve) => {
					setTimeout(() => {
						options.onEvent({
							event: "provider-event",
							data: { type: "text-delta", textDelta: "Feedback text" },
						});
						resolve(undefined); // Resolve after onEvent is called
					}, 10);
				});
			});

			// Should not throw despite Redis errors
			await expect(getAnswerFeedback(answer.id)).resolves.not.toThrow();

			// Wait for async operations
			await new Promise((resolve) => setTimeout(resolve, 20));

			// Should still attempt to publish
			expect(mockPublishFeedbackUpdate).toHaveBeenCalled();
		});

		it("should handle Latitude streaming errors", async () => {
			const { default: getAnswerFeedback } = await import(
				"../../../../src/lib/openai/getAnswerFeedback"
			);

			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);
			const question = await createTestQuestion(evaluation.id, {
				type: "short_answer",
			});
			const answer = await createTestAnswer(question.id, user.id, {
				answerText: "Test answer",
			});

			const streamingError = new Error("Latitude streaming failed");
			mockLatitudeRun.mockImplementation(async (_prompt, options) => {
				return new Promise((_resolve, reject) => {
					setTimeout(() => {
						options.onError(streamingError);
						reject(streamingError); // Reject the promise to propagate the error
					}, 10);
				});
			});

			await new Promise((resolve) => setTimeout(resolve, 20));

			await expect(getAnswerFeedback(answer.id)).rejects.toThrow();

			expect(mockNotifyBugsnag).toHaveBeenCalledWith(
				"get-answer-feedback streaming error:",
				streamingError,
			);
		});

		it("should handle invalid JSON response format", async () => {
			const { default: getAnswerFeedback } = await import(
				"../../../../src/lib/openai/getAnswerFeedback"
			);

			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);
			const question = await createTestQuestion(evaluation.id, {
				type: "short_answer",
			});
			const answer = await createTestAnswer(question.id, user.id, {
				answerText: "Test answer",
			});

			mockLatitudeRun.mockImplementation(async (_prompt, options) => {
				return new Promise((_resolve, reject) => {
					setTimeout(() => {
						try {
							options.onFinished(); // No complete response set, will throw
						} catch (error) {
							reject(error); // Reject with the error thrown by onFinished
						}
					}, 10);
				});
			});

			await expect(getAnswerFeedback(answer.id)).rejects.toThrow(
				"getAnswerFeedback: Invalid response format from Latitude",
			);
		});
	});

	describe("Database Integration", () => {
		it("should update answer record during streaming", async () => {
			const { default: getAnswerFeedback } = await import(
				"../../../../src/lib/openai/getAnswerFeedback"
			);

			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);
			const question = await createTestQuestion(evaluation.id, {
				type: "multiple_choice",
				options: ["A", "B", "C", "D"],
				correctOption: 0,
			});
			const answer = await createTestAnswer(question.id, user.id, {
				selectedOption: 1,
				isCorrect: false,
			});

			mockLatitudeRun.mockImplementation(async (_prompt, options) => {
				// Return a Promise that resolves after all callbacks are executed
				return new Promise((resolve) => {
					setTimeout(() => {
						options.onEvent({
							event: "provider-event",
							data: { type: "text-delta", textDelta: "Incorrect answer" },
						});
					}, 10);

					setTimeout(() => {
						options.onFinished({
							response: { text: "Incorrect answer because..." },
						});
						resolve(undefined); // Resolve after onFinished is called
					}, 20);
				});
			});

			await getAnswerFeedback(answer.id);

			// Wait for async operations
			await new Promise((resolve) => setTimeout(resolve, 30));

			// Verify database was updated
			const updatedAnswer = await testDb
				.selectFrom("answers")
				.selectAll()
				.where("id", "=", answer.id)
				.executeTakeFirst();

			expect(updatedAnswer?.isComplete).toBe(true);
			expect(updatedAnswer?.score).toBe(0);
			expect(updatedAnswer?.feedback).toBe("Incorrect answer because...");
		});
	});
});
