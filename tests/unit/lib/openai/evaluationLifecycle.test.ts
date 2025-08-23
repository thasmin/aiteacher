import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import completeEvaluation from "../../../../src/lib/openai/createEvaluation";
import generateQuestions from "../../../../src/lib/openai/getQuestion";
import {
	createTestAnswer,
	createTestChapter,
	createTestChapterAssessment,
	createTestLearningObjective,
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

// Mock the similar questions search
vi.mock("../../../../src/lib/db/practiceExamQuestions", () => ({
	searchSimilarQuestions: vi.fn().mockResolvedValue([]),
}));

describe("Two-Phase Evaluation Lifecycle", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("Phase 1: Draft Creation", () => {
		it("should create new draft evaluation when none exists", async () => {
			const { latitude } = await import("../../../../src/lib/openai/common");
			const mockRun = vi.mocked(latitude.prompts.run);

			// Mock AI responses
			mockRun
				.mockResolvedValueOnce({
					response: {
						streamType: "object",
						object: {
							lesson: "Initial lesson content",
							knowledgeGap: "Initial knowledge gap",
						},
					},
				})
				.mockResolvedValueOnce({
					response: {
						streamType: "object",
						object: {
							multipleChoiceQuestions: [
								{
									text: "Test question?",
									options: ["A", "B", "C", "D"],
									correctOption: 1,
								},
							],
						},
					},
				});

			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			// Create chapter assessment (required by generateQuestions)
			await createTestChapterAssessment(chapter.id, user.id, {
				answer: "Student's chapter assessment response",
				score: 70,
			});

			// Generate questions (Phase 1)
			const questions = await generateQuestions(lo.id, user.id);

			// Verify draft evaluation was created
			const evaluation = await testDb
				.selectFrom("evaluations")
				.selectAll()
				.where("loId", "=", lo.id)
				.where("userId", "=", user.id)
				.executeTakeFirstOrThrow();

			expect(evaluation.gradedAt).toBeNull(); // Draft state
			expect(evaluation.lesson).toBe("Initial lesson content");
			expect(evaluation.knowledgeGap).toBe("Initial knowledge gap");
			expect(evaluation.score).toBeNull();

			// Verify questions were created
			expect(questions).toHaveLength(1);
			expect(questions[0].text).toBe("Test question?");
		});

		it("should reuse existing draft evaluation", async () => {
			const { latitude } = await import("../../../../src/lib/openai/common");
			const mockRun = vi.mocked(latitude.prompts.run);

			// First call - create initial evaluation
			mockRun
				.mockResolvedValueOnce({
					response: {
						streamType: "object",
						object: {
							lesson: "Original lesson",
							knowledgeGap: "Original gap",
						},
					},
				})
				.mockResolvedValueOnce({
					response: {
						streamType: "object",
						object: {
							multipleChoiceQuestions: [
								{
									text: "Question 1",
									options: ["A", "B", "C", "D"],
									correctOption: 0,
								},
							],
						},
					},
				});

			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			// Create chapter assessment (required by generateQuestions)
			await createTestChapterAssessment(chapter.id, user.id);

			// First call to generateQuestions
			await generateQuestions(lo.id, user.id);

			// Clear mock call history
			mockRun.mockClear();

			// Mock second call - should only generate questions, not lesson
			mockRun.mockResolvedValueOnce({
				response: {
					streamType: "object",
					object: {
						lesson: "Should not be used",
						knowledgeGap: "Should not be used",
					},
				},
			});

			mockRun.mockResolvedValueOnce({
				response: {
					streamType: "object",
					object: {
						multipleChoiceQuestions: [
							{
								text: "Question 2",
								options: ["A", "B", "C", "D"],
								correctOption: 1,
							},
						],
					},
				},
			});

			// Second call should reuse the existing evaluation  
			const questions = await generateQuestions(lo.id, user.id);

			// Verify only one evaluation exists
			const evaluations = await testDb
				.selectFrom("evaluations")
				.selectAll()
				.where("loId", "=", lo.id)
				.where("userId", "=", user.id)
				.execute();

			expect(evaluations).toHaveLength(1);
			expect(evaluations[0].lesson).toBe("Original lesson"); // Preserved

			// Verify questions include both old and new
			const allQuestions = await testDb
				.selectFrom("questions")
				.selectAll()
				.where("evalId", "=", evaluations[0].id)
				.execute();

			expect(allQuestions).toHaveLength(2);
		});
	});

	describe("Phase 2: Completion and New Draft", () => {
		it("should complete evaluation and create new draft in single transaction", async () => {
			const { latitude } = await import("../../../../src/lib/openai/common");
			const mockRun = vi.mocked(latitude.prompts.run);

			// Setup initial evaluation
			mockRun
				.mockResolvedValueOnce({
					response: {
						streamType: "object",
						object: {
							lesson: "Original lesson for study",
							knowledgeGap: "Original gap for motivation",
						},
					},
				})
				.mockResolvedValueOnce({
					response: {
						streamType: "object",
						object: {
							multipleChoiceQuestions: [
								{
									text: "What is 2+2?",
									options: ["3", "4", "5", "6"],
									correctOption: 1,
								},
							],
						},
					},
				});

			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			// Create chapter assessment (required by generateQuestions)
			await createTestChapterAssessment(chapter.id, user.id);

			// Phase 1: Generate questions and create draft
			const questions = await generateQuestions(lo.id, user.id);
			const originalEvaluation = await testDb
				.selectFrom("evaluations")
				.selectAll()
				.where("loId", "=", lo.id)
				.where("userId", "=", user.id)
				.executeTakeFirstOrThrow();

			// Add answer
			await createTestAnswer(questions[0].id, user.id, {
				selectedOption: 0, // Wrong answer
				isCorrect: false,
			});

			// Mock completion response
			mockRun.mockResolvedValueOnce({
				response: {
					streamType: "object",
					object: {
						score: 75,
						lesson: "Updated lesson based on wrong answer",
						knowledgeGap: "Refined gap focusing on arithmetic",
					},
				},
			});

			// Phase 2: Complete evaluation
			await completeEvaluation({ userId: user.id }, originalEvaluation.id);

			// Verify we now have exactly 2 evaluations
			const allEvaluations = await testDb
				.selectFrom("evaluations")
				.selectAll()
				.where("loId", "=", lo.id)
				.where("userId", "=", user.id)
				.orderBy("createdAt")
				.execute();

			expect(allEvaluations).toHaveLength(2);

			// First evaluation (historical record)
			const completed = allEvaluations[0];
			expect(completed.id).toBe(originalEvaluation.id);
			expect(completed.gradedAt).not.toBeNull();
			expect(completed.score).toBe(75);
			expect(completed.lesson).toBe("Original lesson for study"); // Historical preservation
			expect(completed.knowledgeGap).toBe("Original gap for motivation");

			// Second evaluation (new draft for future study)
			const newDraft = allEvaluations[1];
			expect(newDraft.gradedAt).toBeNull(); // Draft state
			expect(newDraft.score).toBeNull();
			expect(newDraft.lesson).toBe("Updated lesson based on wrong answer");
			expect(newDraft.knowledgeGap).toBe("Refined gap focusing on arithmetic");
		});

		it("should handle multiple study cycles correctly", async () => {
			const { latitude } = await import("../../../../src/lib/openai/common");
			const mockRun = vi.mocked(latitude.prompts.run);

			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			// Create chapter assessment (required by generateQuestions)
			await createTestChapterAssessment(chapter.id, user.id);

			// Cycle 1: Initial study
			mockRun
				.mockResolvedValueOnce({
					response: {
						streamType: "object",
						object: { lesson: "Lesson 1", knowledgeGap: "Gap 1" },
					},
				})
				.mockResolvedValueOnce({
					response: {
						streamType: "object",
						object: {
							multipleChoiceQuestions: [
								{
									text: "Q1",
									options: ["A", "B", "C", "D"],
									correctOption: 0,
								},
							],
						},
					},
				});

			const questions1 = await generateQuestions(lo.id, user.id);
			await createTestAnswer(questions1[0].id, user.id, {
				selectedOption: 1,
				isCorrect: false,
			});

			mockRun.mockResolvedValueOnce({
				response: {
					streamType: "object",
					object: {
						score: 60,
						lesson: "Lesson 2 (improved)",
						knowledgeGap: "Gap 2 (refined)",
					},
				},
			});

			const eval1 = await testDb
				.selectFrom("evaluations")
				.selectAll()
				.where("loId", "=", lo.id)
				.where("userId", "=", user.id)
				.where("gradedAt", "is", null)
				.executeTakeFirstOrThrow();

			await completeEvaluation({ userId: user.id }, eval1.id);

			// Cycle 2: Study again with improved content
			mockRun
				.mockResolvedValueOnce({
					response: {
						streamType: "object",
						object: {
							lesson: "Lesson 2 (improved)",
							knowledgeGap: "Gap 2 (refined)",
						},
					},
				})
				.mockResolvedValueOnce({
					response: {
						streamType: "object",
						object: {
							multipleChoiceQuestions: [
								{
									text: "Q2",
									options: ["A", "B", "C", "D"],
									correctOption: 2,
								},
							],
						},
					},
				});

			const questions2 = await generateQuestions(lo.id, user.id);
			await createTestAnswer(questions2[0].id, user.id, {
				selectedOption: 2,
				isCorrect: true,
			});

			mockRun.mockResolvedValueOnce({
				response: {
					streamType: "object",
					object: {
						score: 95,
						lesson: "Lesson 3 (mastery)",
						knowledgeGap: "Gap 3 (minimal)",
					},
				},
			});

			const eval2 = await testDb
				.selectFrom("evaluations")
				.selectAll()
				.where("loId", "=", lo.id)
				.where("userId", "=", user.id)
				.where("gradedAt", "is", null)
				.executeTakeFirstOrThrow();

			await completeEvaluation({ userId: user.id }, eval2.id);

			// Verify complete history
			const allEvaluations = await testDb
				.selectFrom("evaluations")
				.selectAll()
				.where("loId", "=", lo.id)
				.where("userId", "=", user.id)
				.orderBy("createdAt")
				.execute();

			expect(allEvaluations).toHaveLength(3);

			// First completed evaluation (score: 60)
			expect(allEvaluations[0].gradedAt).not.toBeNull();
			expect(allEvaluations[0].score).toBe(60);
			expect(allEvaluations[0].lesson).toBe("Lesson 1");

			// Second completed evaluation (score: 95)
			expect(allEvaluations[1].gradedAt).not.toBeNull();
			expect(allEvaluations[1].score).toBe(95);
			expect(allEvaluations[1].lesson).toBe("Lesson 2 (improved)");

			// Third draft evaluation (for future study)
			expect(allEvaluations[2].gradedAt).toBeNull();
			expect(allEvaluations[2].score).toBeNull();
			expect(allEvaluations[2].lesson).toBe("Lesson 3 (mastery)");
		});
	});

	describe("Integration with latest_evaluations view", () => {
		it("should correctly show latest graded evaluation in view", async () => {
			const { latitude } = await import("../../../../src/lib/openai/common");
			const mockRun = vi.mocked(latitude.prompts.run);

			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			// Create chapter assessment (required by generateQuestions)
			await createTestChapterAssessment(chapter.id, user.id);

			// Setup evaluation and completion
			mockRun
				.mockResolvedValueOnce({
					response: {
						streamType: "object",
						object: { lesson: "Test lesson", knowledgeGap: "Test gap" },
					},
				})
				.mockResolvedValueOnce({
					response: {
						streamType: "object",
						object: {
							multipleChoiceQuestions: [
								{
									text: "Test?",
									options: ["A", "B", "C", "D"],
									correctOption: 0,
								},
							],
						},
					},
				});

			const questions = await generateQuestions(lo.id, user.id);
			await createTestAnswer(questions[0].id, user.id, {
				selectedOption: 0,
				isCorrect: false,
			});

			mockRun.mockResolvedValueOnce({
				response: {
					streamType: "object",
					object: {
						score: 88,
						lesson: "Updated lesson",
						knowledgeGap: "Updated gap",
					},
				},
			});

			const evaluation = await testDb
				.selectFrom("evaluations")
				.selectAll()
				.where("loId", "=", lo.id)
				.where("userId", "=", user.id)
				.where("gradedAt", "is", null)
				.executeTakeFirstOrThrow();

			await completeEvaluation({ userId: user.id }, evaluation.id);

			// Check latest_evaluations view shows the graded evaluation, not the new draft
			const latestEval = await testDb
				.selectFrom("latestEvaluations")
				.selectAll()
				.where("loId", "=", lo.id)
				.where("userId", "=", user.id)
				.executeTakeFirst();

			expect(latestEval).toBeDefined();
			if (!latestEval) return;
			expect(latestEval.gradedAt).not.toBeNull();
			expect(latestEval.score).toBe(88);
			// Should show historical content, not new draft content
			expect(latestEval.lesson).toBe("Test lesson");
		});
	});
});
