import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { openai as _openai } from "../../../../src/lib/openai/common";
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

// Mock OpenAI
const mockOpenAIStream = vi.fn();
const mockOpenAIParse = vi.fn();
const openai = vi.mocked(_openai);
openai.responses.stream = mockOpenAIStream;
openai.responses.parse = mockOpenAIParse;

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

/**
 * Mock streaming setup with helper methods for event simulation
 */
interface StreamingMock {
	stream: any;
	setupDeltaCallback: (text: string, delay?: number) => void;
	setupDoneCallback: (text: string, delay?: number) => void;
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

function createStreamingMock(): StreamingMock {
	// Store handlers to avoid race condition
	let deltaHandler: ((event: { delta: string }) => void) | null = null;
	let doneHandler: ((event: { text: string }) => void) | null = null;

	const mockStream = {
		on: vi.fn().mockImplementation((event: string, handler: any) => {
			// Immediately store handlers when they're registered
			if (event === "response.output_text.delta") {
				deltaHandler = handler;
			} else if (event === "response.output_text.done") {
				doneHandler = handler;
			}
			return mockStream;
		}),
		finalResponse: vi.fn().mockResolvedValue(undefined),
	};

	mockOpenAIStream.mockReturnValue(mockStream);

	const setupDeltaCallback = (text: string, delay = 10) => {
		setTimeout(() => {
			// Use stored handler directly instead of searching mock calls
			deltaHandler?.({ delta: text });
		}, delay);
	};

	const setupDoneCallback = (text: string, delay = 30) => {
		setTimeout(() => {
			// Use stored handler directly instead of searching mock calls
			doneHandler?.({ text });
		}, delay);
	};

	return { stream: mockStream, setupDeltaCallback, setupDoneCallback };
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

			// Mock streaming response
			const { setupDeltaCallback, setupDoneCallback } = createStreamingMock();

			await getAnswerFeedback(answer.id);
			setupDeltaCallback("This answer is ", 10);
			setupDeltaCallback("incorrect because...", 20);
			setupDoneCallback("This answer is incorrect because...", 30);

			// Wait for async operations
			await new Promise((resolve) => setTimeout(resolve, 40));

			// Verify Redis publishing was called during streaming
			// Should have 3 calls: two deltas and one completion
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
			expect(mockPublishFeedbackUpdate).toHaveBeenNthCalledWith(
				3,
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
			expect(mockOpenAIStream).not.toHaveBeenCalled();
			expect(mockPublishFeedbackUpdate).not.toHaveBeenCalled();
		});
	});

	describe("Short Answer Questions", () => {
		it("should stream feedback updates for short answer questions", async () => {
			const { user, evaluation, question, answer } =
				await createShortAnswerScenario("This is a test answer");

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
		});

		it("should handle partial JSON parsing during streaming", async () => {
			const { evaluation, answer } = await createShortAnswerScenario(
				"This is a test answer",
			);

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
			const { answer } = await createMultipleChoiceScenario(false);

			// Mock Redis publishing to fail
			mockPublishFeedbackUpdate.mockRejectedValue(
				new Error("Redis connection failed"),
			);

			const promise = getAnswerFeedback(answer.id);
			const { setupDeltaCallback } = createStreamingMock();
			setupDeltaCallback("Feedback text", 10);

			// Should not throw despite Redis errors
			await expect(promise).resolves.not.toThrow();

			// Wait for async operations
			await new Promise((resolve) => setTimeout(resolve, 20));

			// Should still attempt to publish
			expect(mockPublishFeedbackUpdate).toHaveBeenCalled();
		});

		it("should handle OpenAI streaming errors", async () => {
			const { answer } = await createShortAnswerScenario(
				"This is a test answer",
			);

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
			const { answer } = await createShortAnswerScenario();

			mockOpenAIParse.mockResolvedValue({
				output_parsed: null,
			} as any);

			await expect(getAnswerFeedback(answer.id)).rejects.toThrow(
				"short-answer-feedback: No response from OpenAI",
			);
		});
	});

	describe("Database Integration", () => {
		it("should update answer record during streaming", async () => {
			const { answer } = await createMultipleChoiceScenario(false);

			const { setupDeltaCallback, setupDoneCallback } = createStreamingMock();

			const promise = getAnswerFeedback(answer.id);
			setupDeltaCallback("Incorrect answer", 10);
			setupDoneCallback("Incorrect answer because...", 20);
			await promise;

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
