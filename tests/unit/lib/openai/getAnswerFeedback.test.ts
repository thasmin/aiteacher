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

// Mock OpenAI
const mockOpenAIStream = vi.fn();
const mockOpenAIParse = vi.fn();
vi.mock("../../../../src/lib/openai/common", () => ({
	openai: {
		responses: {
			stream: mockOpenAIStream,
			parse: mockOpenAIParse,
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
			const mockStream = {
				on: vi.fn().mockReturnThis(),
				finalResponse: vi.fn().mockResolvedValue(undefined),
			};
			mockOpenAIStream.mockReturnValue(mockStream);

			// Simulate the streaming events
			setTimeout(() => {
				const deltaCallback = mockStream.on.mock.calls.find(
					(call) => call[0] === "response.output_text.delta",
				)?.[1];
				if (deltaCallback) {
					deltaCallback({ delta: "This answer is " });
				}
			}, 10);

			setTimeout(() => {
				const deltaCallback = mockStream.on.mock.calls.find(
					(call) => call[0] === "response.output_text.delta",
				)?.[1];
				if (deltaCallback) {
					deltaCallback({ delta: "incorrect because..." });
				}
			}, 20);

			setTimeout(() => {
				const doneCallback = mockStream.on.mock.calls.find(
					(call) => call[0] === "response.output_text.done",
				)?.[1];
				if (doneCallback) {
					doneCallback({ text: "This answer is incorrect because..." });
				}
			}, 30);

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
			expect(mockOpenAIStream).not.toHaveBeenCalled();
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

			// Mock parse response for short answer
			mockOpenAIParse.mockResolvedValue({
				output_parsed: {
					score: 85,
					feedback:
						"Good answer, but could be improved by adding more details.",
				},
			} as any);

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
					isComplete: true,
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

			mockOpenAIParse.mockResolvedValue({
				output_parsed: {
					score: 75,
					feedback: "Partial feedback text",
				},
			} as any);

			await getAnswerFeedback(answer.id);

			expect(mockPublishFeedbackUpdate).toHaveBeenCalledWith(
				`feedback:${evaluation.id}`,
				expect.objectContaining({
					feedback: "Partial feedback text",
					isComplete: true,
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

			const mockStream = {
				on: vi.fn().mockReturnThis(),
				finalResponse: vi.fn().mockResolvedValue(undefined),
			};
			mockOpenAIStream.mockReturnValue(mockStream);

			setTimeout(() => {
				const deltaCallback = mockStream.on.mock.calls.find(
					(call) => call[0] === "response.output_text.delta",
				)?.[1];
				if (deltaCallback) {
					deltaCallback({ delta: "Feedback text" });
				}
			}, 10);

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

			const streamingError = new Error("OpenAI streaming failed");
			mockOpenAIParse.mockImplementation(() => {
				throw streamingError;
			});

			await new Promise((resolve) => setTimeout(resolve, 20));

			await expect(getAnswerFeedback(answer.id)).rejects.toThrow();

			expect(mockNotifyBugsnag).toHaveBeenCalledWith(
				`get-short-answer-feedback error for ${answer.id}:`,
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

			mockOpenAIParse.mockResolvedValue({
				output_parsed: null,
			} as any);

			await expect(getAnswerFeedback(answer.id)).rejects.toThrow(
				"getAnswerFeedback: No response from OpenAI",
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

			const mockStream = {
				on: vi.fn().mockReturnThis(),
				finalResponse: vi.fn().mockResolvedValue(undefined),
			};
			mockOpenAIStream.mockReturnValue(mockStream);

			setTimeout(() => {
				const deltaCallback = mockStream.on.mock.calls.find(
					(call) => call[0] === "response.output_text.delta",
				)?.[1];
				if (deltaCallback) {
					deltaCallback({ delta: "Incorrect answer" });
				}
			}, 10);

			setTimeout(() => {
				const doneCallback = mockStream.on.mock.calls.find(
					(call) => call[0] === "response.output_text.done",
				)?.[1];
				if (doneCallback) {
					doneCallback({ text: "Incorrect answer because..." });
				}
			}, 20);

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
