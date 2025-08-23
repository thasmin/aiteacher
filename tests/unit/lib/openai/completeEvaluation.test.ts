import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import completeEvaluation from "../../../../src/lib/openai/createEvaluation";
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

// Mock the latitude API
vi.mock("../../../../src/lib/openai/common", () => ({
	latitude: {
		prompts: {
			run: vi.fn(),
		},
	},
}));

describe("completeEvaluation", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("should complete evaluation and create new draft evaluation", async () => {
		const { latitude } = await import("../../../../src/lib/openai/common");
		const mockRun = vi.mocked(latitude.prompts.run);

		// Mock AI response
		mockRun.mockResolvedValue({
			response: {
				streamType: "object",
				object: {
					score: 85,
					lesson: "Updated lesson content based on performance",
					knowledgeGap: "Updated knowledge gap based on wrong answers",
				},
			},
		});

		// Setup test data
		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);
		const lo = await createTestLearningObjective(chapter.id);

		// Create initial evaluation with original lesson/knowledge gap
		const originalEvaluation = await createTestEvaluation(user.id, lo.id, {
			lesson: "Original lesson content",
			knowledgeGap: "Original knowledge gap",
		});

		// Add questions and answers
		const question1 = await createTestQuestion(originalEvaluation.id, {
			type: "multiple_choice",
			options: ["A", "B", "C", "D"],
			correctOption: 1,
		});
		const question2 = await createTestQuestion(originalEvaluation.id, {
			type: "short_answer",
		});

		await createTestAnswer(question1.id, user.id, {
			selectedOption: 0, // Wrong answer
			isCorrect: false,
		});
		await createTestAnswer(question2.id, user.id, {
			answerText: "Test answer",
			score: 70,
			feedback: "Good attempt",
		});

		// Execute completeEvaluation
		await completeEvaluation({ userId: user.id }, originalEvaluation.id);

		// Verify the original evaluation was completed (preserving original content)
		const completedEvaluation = await testDb
			.selectFrom("evaluations")
			.selectAll()
			.where("id", "=", originalEvaluation.id)
			.executeTakeFirstOrThrow();

		expect(completedEvaluation.gradedAt).not.toBeNull();
		expect(completedEvaluation.score).toBe(85);
		expect(completedEvaluation.lesson).toBe("Original lesson content"); // Preserved!
		expect(completedEvaluation.knowledgeGap).toBe("Original knowledge gap"); // Preserved!

		// Verify a new draft evaluation was created
		const allEvaluations = await testDb
			.selectFrom("evaluations")
			.selectAll()
			.where("loId", "=", lo.id)
			.where("userId", "=", user.id)
			.execute();

		expect(allEvaluations).toHaveLength(2);

		const newEvaluation = allEvaluations.find(
			(e) => e.id !== originalEvaluation.id,
		);
		expect(newEvaluation).toBeDefined();
		if (!newEvaluation) return;
		expect(newEvaluation.gradedAt).toBeNull(); // Draft state
		expect(newEvaluation.lesson).toBe(
			"Updated lesson content based on performance",
		);
		expect(newEvaluation.knowledgeGap).toBe(
			"Updated knowledge gap based on wrong answers",
		);
	});

	it("should throw error if evaluation belongs to different user", async () => {
		const user1 = await createTestUser();
		const user2 = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);
		const lo = await createTestLearningObjective(chapter.id);

		const evaluation = await createTestEvaluation(user1.id, lo.id);

		await expect(
			completeEvaluation({ userId: user2.id }, evaluation.id),
		).rejects.toThrow("completeEvaluation: No chapter found");
	});

	it("should throw error if not all questions are answered", async () => {
		const { latitude } = await import("../../../../src/lib/openai/common");
		const mockRun = vi.mocked(latitude.prompts.run);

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
			completeEvaluation({ userId: user.id }, evaluation.id),
		).rejects.toThrow("completeEvaluation: At least one question not answered");
	});

	it("should handle both multiple choice and short answer questions correctly", async () => {
		const { latitude } = await import("../../../../src/lib/openai/common");
		const mockRun = vi.mocked(latitude.prompts.run);

		mockRun.mockResolvedValue({
			response: {
				streamType: "object",
				object: {
					score: 90,
					lesson: "Mixed question lesson",
					knowledgeGap: "Mixed question gap",
				},
			},
		});

		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);
		const lo = await createTestLearningObjective(chapter.id);

		const evaluation = await createTestEvaluation(user.id, lo.id);

		const mcQuestion = await createTestQuestion(evaluation.id, {
			type: "multiple_choice",
			text: "MC Question",
			options: ["A", "B", "C", "D"],
			correctOption: 2,
		});

		const saQuestion = await createTestQuestion(evaluation.id, {
			type: "short_answer",
			text: "SA Question",
		});

		await createTestAnswer(mcQuestion.id, user.id, {
			selectedOption: 0, // Wrong (correct is 2)
			isCorrect: false,
		});

		await createTestAnswer(saQuestion.id, user.id, {
			answerText: "Detailed answer",
			score: 85,
			feedback: "Excellent explanation",
		});

		await completeEvaluation({ userId: user.id }, evaluation.id);

		// Verify the AI prompt was called with correct answer descriptions
		expect(mockRun).toHaveBeenCalledWith(
			"create-evaluation",
			expect.objectContaining({
				parameters: expect.objectContaining({
					answerDescriptions: expect.stringContaining("answered incorrectly"),
				}),
			}),
		);
	});

	it("should not modify database when AI call fails", async () => {
		const { latitude } = await import("../../../../src/lib/openai/common");
		const mockRun = vi.mocked(latitude.prompts.run);

		// Mock AI failure
		mockRun.mockResolvedValue({
			response: {
				streamType: "text",
				text: "Invalid response",
			},
		});

		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);
		const lo = await createTestLearningObjective(chapter.id);

		const originalEvaluation = await createTestEvaluation(user.id, lo.id);
		const question = await createTestQuestion(originalEvaluation.id);
		await createTestAnswer(question.id, user.id, {
			selectedOption: 0,
			isCorrect: false,
		});

		await expect(
			completeEvaluation({ userId: user.id }, originalEvaluation.id),
		).rejects.toThrow("completeEvaluation: No response from Latitude");

		// Verify original evaluation wasn't modified
		const unchangedEvaluation = await testDb
			.selectFrom("evaluations")
			.selectAll()
			.where("id", "=", originalEvaluation.id)
			.executeTakeFirstOrThrow();

		// The evaluation should remain exactly as originally created
		expect(unchangedEvaluation.gradedAt).toEqual(originalEvaluation.gradedAt);
		expect(unchangedEvaluation.score).toEqual(originalEvaluation.score);
		expect(unchangedEvaluation.lesson).toEqual(originalEvaluation.lesson);

		// Verify no new evaluation was created
		const allEvaluations = await testDb
			.selectFrom("evaluations")
			.selectAll()
			.where("loId", "=", lo.id)
			.where("userId", "=", user.id)
			.execute();

		expect(allEvaluations).toHaveLength(1);
	});
});
