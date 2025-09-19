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

// Mock operations instead of OpenAI directly
const mockMultipleChoiceFeedbackOp = vi.fn();
const mockShortAnswerFeedbackOp = vi.fn();

vi.mock("../../../../src/lib/openai/operations", () => ({
	default: {
		stream: {
			multipleChoiceFeedback: mockMultipleChoiceFeedbackOp,
		},
		parse: {
			shortAnswerFeedback: mockShortAnswerFeedbackOp,
		},
	},
}));

// Test Data Factories
/**
 * Complete test scenario with all entities from user to answer
 */
interface TestScenario {
	user: any;
	title: any;
	chapter: any;
	lo: any;
	evaluation: any;
	question: any;
	answer: any;
}

async function createTestScenario(options: {
	questionType: "multiple_choice" | "short_answer";
	isCorrect?: boolean;
	selectedOption?: number;
	answerText?: string;
	questionOptions?: string[];
	correctOption?: number;
}): Promise<TestScenario> {
	const user = await createTestUser();
	const title = await createTestTitle();
	const chapter = await createTestChapter(title.id);
	const lo = await createTestLearningObjective(chapter.id);
	const evaluation = await createTestEvaluation(user.id, lo.id);

	const question = await createTestQuestion(evaluation.id, {
		type: options.questionType,
		...(options.questionType === "multiple_choice" && {
			options: options.questionOptions || [
				"Option A",
				"Option B",
				"Option C",
				"Option D",
			],
			correctOption: options.correctOption ?? 2,
		}),
	});

	const answer = await createTestAnswer(question.id, user.id, {
		...(options.questionType === "multiple_choice" && {
			selectedOption:
				options.selectedOption ??
				(options.isCorrect ? options.correctOption : 0),
			isCorrect: options.isCorrect ?? false,
		}),
		...(options.questionType === "short_answer" && {
			answerText: options.answerText || "Test answer",
		}),
	});

	return { user, title, chapter, lo, evaluation, question, answer };
}

// Parameterized Test Helpers
function createMultipleChoiceScenario(isCorrect: boolean) {
	return createTestScenario({
		questionType: "multiple_choice",
		isCorrect,
		selectedOption: isCorrect ? 2 : 0,
		correctOption: 2,
		questionOptions: ["Option A", "Option B", "Option C", "Option D"],
	});
}

function createShortAnswerScenario(answerText = "Test answer") {
	return createTestScenario({
		questionType: "short_answer",
		answerText,
	});
}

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

describe("getAnswerFeedback with Redis Streaming", () => {
	let getAnswerFeedback: (answerId: number) => Promise<any>;
	beforeAll(async () => {
		await setupTestDatabase();
		getAnswerFeedback = await import(
			"../../../../src/lib/openai/getAnswerFeedback"
		).then((mod) => mod.default);
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("Multiple Choice Questions", () => {
		it("should stream feedback updates for incorrect multiple choice answers", async () => {
			const { user, evaluation, question, answer } =
				await createMultipleChoiceScenario(false);

			// Mock the multiple choice feedback operation
			mockMultipleChoiceFeedbackOp.mockImplementation((_params, handlers) => {
				// Simulate streaming with immediate calls
				handlers.onDelta("This answer is ");
				handlers.onDelta("incorrect because...");
				handlers.onComplete("This answer is incorrect because...");
			});

			await getAnswerFeedback(answer.id);

			// Wait for async operations to complete
			await new Promise((resolve) => setTimeout(resolve, 50));

			// Verify the streaming operation was called
			expect(mockMultipleChoiceFeedbackOp).toHaveBeenCalled();

			// Verify Redis publishing was called during streaming
			// Should have at least 2 calls: deltas and completion
			expect(mockPublishFeedbackUpdate).toHaveBeenCalledTimes(3);

			// First call should be the first delta
			expect(mockPublishFeedbackUpdate).toHaveBeenNthCalledWith(
				1,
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

			// Second call should be the second delta with accumulated text
			expect(mockPublishFeedbackUpdate).toHaveBeenNthCalledWith(
				2,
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

			// Third call should be the completion

			// Verify the completion call (final call)
			expect(mockPublishFeedbackUpdate).toHaveBeenLastCalledWith(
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
			const { answer } = await createMultipleChoiceScenario(true);

			const result = await getAnswerFeedback(answer.id);

			expect(result.score).toBe(100);
			expect(result.feedback).toBe("");
			expect(mockMultipleChoiceFeedbackOp).not.toHaveBeenCalled();
			expect(mockPublishFeedbackUpdate).not.toHaveBeenCalled();
		});
	});

	describe("Short Answer Questions", () => {
		it("should stream feedback updates for short answer questions", async () => {
			const { user, evaluation, question, answer } =
				await createShortAnswerScenario("This is a test answer");

			// Mock parse response for short answer
			mockShortAnswerFeedbackOp.mockResolvedValue({
				score: 85,
				feedback: "Good answer, but could be improved by adding more details.",
			});

			await getAnswerFeedback(answer.id);

			// Wait for async operations
			await new Promise((resolve) => setTimeout(resolve, 50));

			// Verify the short answer operation was called
			expect(mockShortAnswerFeedbackOp).toHaveBeenCalled();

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
		});

		it("should handle partial JSON parsing during streaming", async () => {
			const { evaluation, answer } = await createShortAnswerScenario(
				"This is a test answer",
			);

			mockShortAnswerFeedbackOp.mockResolvedValue({
				score: 75,
				feedback: "Partial feedback text",
			});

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
			const { answer } = await createMultipleChoiceScenario(false);

			// Mock Redis publishing to fail
			mockPublishFeedbackUpdate.mockRejectedValue(
				new Error("Redis connection failed"),
			);

			// Mock the multiple choice feedback operation
			mockMultipleChoiceFeedbackOp.mockImplementation((_params, handlers) => {
				handlers.onDelta("Feedback text");
				handlers.onComplete("Complete feedback text");
			});

			// Should not throw despite Redis errors
			await expect(getAnswerFeedback(answer.id)).resolves.not.toThrow();

			// Wait for async operations
			await new Promise((resolve) => setTimeout(resolve, 50));

			// Should still attempt to publish
			expect(mockPublishFeedbackUpdate).toHaveBeenCalled();
		});

		it("should handle OpenAI streaming errors", async () => {
			const { answer } = await createShortAnswerScenario(
				"This is a test answer",
			);

			const streamingError = new Error("OpenAI streaming failed");
			mockShortAnswerFeedbackOp.mockRejectedValue(streamingError);

			await expect(getAnswerFeedback(answer.id)).rejects.toThrow();

			expect(mockNotifyBugsnag).toHaveBeenCalledWith(
				`get-short-answer-feedback error for ${answer.id}:`,
				streamingError,
			);
		});

		it("should handle invalid JSON response format", async () => {
			const { answer } = await createShortAnswerScenario();

			mockShortAnswerFeedbackOp.mockResolvedValue(null);

			await expect(getAnswerFeedback(answer.id)).rejects.toThrow();
		});
	});

	describe("Database Integration", () => {
		it("should update answer record during streaming", async () => {
			const { answer } = await createMultipleChoiceScenario(false);

			// Mock the multiple choice feedback operation
			mockMultipleChoiceFeedbackOp.mockImplementation((_params, handlers) => {
				handlers.onDelta("Incorrect answer");
				handlers.onComplete("Incorrect answer because...");
			});

			await getAnswerFeedback(answer.id);

			// Wait for async database operations
			await new Promise((resolve) => setTimeout(resolve, 100));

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
