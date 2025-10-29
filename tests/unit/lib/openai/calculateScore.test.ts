import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import calculateScore from "../../../../src/lib/openai/calculateScore";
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

describe("calculateScore", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("should calculate score and set gradedAt without modifying lesson or knowledgeGap", async () => {
		// Mock AI response (only score, no lesson or knowledgeGap)
		const { openai } = await import("../../../../src/lib/openai/common");
		const mockOpenAI = vi.mocked(openai.responses.parse);
		mockOpenAI.mockResolvedValue({
			output_parsed: {
				score: 85,
			},
		} as any);

		// Setup test data
		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);
		const lo = await createTestLearningObjective(chapter.id);

		// Create draft evaluation with original content
		const evaluation = await createTestEvaluation(user.id, lo.id, {
			lesson: "Original lesson that student studied",
			knowledgeGap: "Original knowledge gap",
		});

		// Add questions and answers
		const question = await createTestQuestion(evaluation.id, {
			type: "multiple_choice",
			options: ["A", "B", "C", "D"],
			correctOption: 1,
		});

		await createTestAnswer(question.id, user.id, {
			selectedOption: 0, // Wrong answer
			isCorrect: false,
		});

		// Execute calculateScore
		await calculateScore({ userId: user.id }, evaluation.id);

		// Verify evaluation was updated with score and gradedAt
		const updatedEvaluation = await testDb
			.selectFrom("evaluations")
			.selectAll()
			.where("id", "=", evaluation.id)
			.executeTakeFirstOrThrow();

		expect(updatedEvaluation.score).toBe(85);
		expect(updatedEvaluation.gradedAt).not.toBeNull();
		// Historical preservation: lesson and knowledgeGap should NOT be modified
		expect(updatedEvaluation.lesson).toBe("Original lesson that student studied");
		expect(updatedEvaluation.knowledgeGap).toBe("Original knowledge gap");
	});

	it("should handle multiple choice questions correctly", async () => {
		const { openai } = await import("../../../../src/lib/openai/common");
		const mockOpenAI = vi.mocked(openai.responses.parse);
		mockOpenAI.mockResolvedValue({
			output_parsed: {
				score: 90,
			},
		} as any);

		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);
		const lo = await createTestLearningObjective(chapter.id);

		const evaluation = await createTestEvaluation(user.id, lo.id);

		const q1 = await createTestQuestion(evaluation.id, {
			type: "multiple_choice",
			text: "Question 1",
			options: ["A", "B", "C", "D"],
			correctOption: 2,
		});

		const q2 = await createTestQuestion(evaluation.id, {
			type: "multiple_choice",
			text: "Question 2",
			options: ["A", "B", "C", "D"],
			correctOption: 0,
		});

		await createTestAnswer(q1.id, user.id, {
			selectedOption: 2, // Correct
			isCorrect: true,
		});

		await createTestAnswer(q2.id, user.id, {
			selectedOption: 1, // Wrong
			isCorrect: false,
		});

		await calculateScore({ userId: user.id }, evaluation.id);

		// Verify the AI prompt was called with correct answer descriptions
		expect(mockOpenAI).toHaveBeenCalledWith(
			expect.objectContaining({
				model: "gpt-5-mini",
				input: expect.stringContaining("answered correctly"),
			}),
		);
		expect(mockOpenAI).toHaveBeenCalledWith(
			expect.objectContaining({
				model: "gpt-5-mini",
				input: expect.stringContaining("answered incorrectly"),
			}),
		);
	});

	it("should handle short answer questions with feedback", async () => {
		const { openai } = await import("../../../../src/lib/openai/common");
		const mockOpenAI = vi.mocked(openai.responses.parse);
		mockOpenAI.mockResolvedValue({
			output_parsed: {
				score: 75,
			},
		} as any);

		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);
		const lo = await createTestLearningObjective(chapter.id);

		const evaluation = await createTestEvaluation(user.id, lo.id);

		const question = await createTestQuestion(evaluation.id, {
			type: "short_answer",
			text: "Explain the concept",
		});

		await createTestAnswer(question.id, user.id, {
			answerText: "Student's detailed answer",
			score: 80,
			feedback: "Good explanation but missing key points",
		});

		await calculateScore({ userId: user.id }, evaluation.id);

		// Verify the AI prompt included short answer details
		expect(mockOpenAI).toHaveBeenCalledWith(
			expect.objectContaining({
				model: "gpt-5-mini",
				input: expect.stringContaining("Student's detailed answer"),
			}),
		);
		expect(mockOpenAI).toHaveBeenCalledWith(
			expect.objectContaining({
				model: "gpt-5-mini",
				input: expect.stringContaining("received a score of 80"),
			}),
		);
		expect(mockOpenAI).toHaveBeenCalledWith(
			expect.objectContaining({
				model: "gpt-5-mini",
				input: expect.stringContaining("Good explanation but missing key points"),
			}),
		);
	});

	it("should track lesson_completed analytics event", async () => {
		const { openai } = await import("../../../../src/lib/openai/common");
		const mockOpenAI = vi.mocked(openai.responses.parse);
		mockOpenAI.mockResolvedValue({
			output_parsed: {
				score: 85,
			},
		} as any);

		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);
		const lo = await createTestLearningObjective(chapter.id);

		const evaluation = await createTestEvaluation(user.id, lo.id);
		const question = await createTestQuestion(evaluation.id);
		await createTestAnswer(question.id, user.id, {
			selectedOption: 0,
			isCorrect: true,
		});

		await calculateScore({ userId: user.id }, evaluation.id);

		// Verify lesson_completed event was tracked
		const events = await testDb
			.selectFrom("analyticsEvents")
			.where("userId", "=", user.id)
			.where("eventType", "=", "lesson_completed")
			.selectAll()
			.execute();

		expect(events).toHaveLength(1);
		expect(events[0].metadata).toMatchObject({
			evalId: evaluation.id,
			loId: lo.id,
			chapterId: chapter.id,
			titleId: title.id,
		});
	});

	it("should throw error if evaluation belongs to different user", async () => {
		const user1 = await createTestUser();
		const user2 = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);
		const lo = await createTestLearningObjective(chapter.id);

		const evaluation = await createTestEvaluation(user1.id, lo.id);

		await expect(
			calculateScore({ userId: user2.id }, evaluation.id),
		).rejects.toThrow("calculateScore: No chapter found");
	});

	it("should throw error if not all questions are answered", async () => {
		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);
		const lo = await createTestLearningObjective(chapter.id);

		const evaluation = await createTestEvaluation(user.id, lo.id);

		// Create question but no answer
		await createTestQuestion(evaluation.id, {
			type: "multiple_choice",
			options: ["A", "B", "C", "D"],
		});

		await expect(
			calculateScore({ userId: user.id }, evaluation.id),
		).rejects.toThrow("calculateScore: At least one question not answered");
	});

	it("should not modify database when AI call fails", async () => {
		// Mock AI failure
		const { openai } = await import("../../../../src/lib/openai/common");
		const mockOpenAI = vi.mocked(openai.responses.parse);
		mockOpenAI.mockResolvedValue({
			output_parsed: null,
		} as any);

		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);
		const lo = await createTestLearningObjective(chapter.id);

		const originalEvaluation = await createTestEvaluation(user.id, lo.id, {
			lesson: "Original lesson",
			knowledgeGap: "Original gap",
			score: null,
			gradedAt: null,
		});
		const question = await createTestQuestion(originalEvaluation.id);
		await createTestAnswer(question.id, user.id, {
			selectedOption: 0,
			isCorrect: false,
		});

		await expect(
			calculateScore({ userId: user.id }, originalEvaluation.id),
		).rejects.toThrow("calculate-score: No response from OpenAI");

		// Verify original evaluation wasn't modified
		const unchangedEvaluation = await testDb
			.selectFrom("evaluations")
			.selectAll()
			.where("id", "=", originalEvaluation.id)
			.executeTakeFirstOrThrow();

		// Should remain unchanged
		expect(unchangedEvaluation.gradedAt).toBeNull();
		expect(unchangedEvaluation.score).toBeNull();
		expect(unchangedEvaluation.lesson).toBe("Original lesson");
		expect(unchangedEvaluation.knowledgeGap).toBe("Original gap");
	});
});
