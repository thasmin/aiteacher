import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createTestAnswer,
	createTestChapter,
	createTestEvaluation,
	createTestLearningObjective,
	createTestQuestion,
	createTestTitle,
	createTestUser,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { testDb } from "../../db/test-db";

// Mock AI responses
vi.mock("../../../src/lib/openai/common", () => ({
	openai: {
		responses: {
			parse: vi.fn(),
		},
	},
	zodTextFormat: vi.fn().mockReturnValue({
		type: "json_schema",
		json_schema: {},
	}),
}));

describe("Chapter Review Evaluation Tests", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("generateChapterReview", () => {
		it("should create chapter review evaluation with knowledge gaps from all LOs", async () => {
			const { openai } = await import("../../../src/lib/openai/common");
			const mockOpenAI = vi.mocked(openai.responses.parse);
			mockOpenAI.mockResolvedValue({
				output_parsed: {
					lesson: "Chapter review lesson covering all gaps",
					overallGap: "Student needs reinforcement in areas X and Y",
					multipleChoiceQuestions: [
						{
							text: "Review question 1",
							options: ["A", "B", "C", "D"],
							correctOption: 2,
						},
						{
							text: "Review question 2",
							options: ["W", "X", "Y", "Z"],
							correctOption: 0,
						},
					],
				},
			} as any);

			const user = await createTestUser();
			const title = await createTestTitle({ slug: "test-title" });
			const chapter = await createTestChapter(title.id, {
				slug: "test-chapter",
			});

			// Create 2 learning objectives with completed evaluations
			const lo1 = await createTestLearningObjective(chapter.id, {
				name: "LO 1",
			});
			const lo2 = await createTestLearningObjective(chapter.id, {
				name: "LO 2",
			});

			// Complete evaluations for both LOs
			const eval1 = await createTestEvaluation(user.id, lo1.id, {
				lesson: "Lesson 1",
				knowledgeGap: "Needs work on concept A",
				completedAt: new Date(),
			});
			const eval2 = await createTestEvaluation(user.id, lo2.id, {
				lesson: "Lesson 2",
				knowledgeGap: "Needs work on concept B",
				completedAt: new Date(),
			});

			// Add some incorrect answers
			const q1 = await createTestQuestion(eval1.id, {
				type: "multiple_choice",
				text: "Question about concept A",
			});
			const q2 = await createTestQuestion(eval2.id, {
				type: "short_answer",
				text: "Explain concept B",
			});

			await createTestAnswer(q1.id, user.id, {
				isCorrect: false,
			});
			await createTestAnswer(q2.id, user.id, {
				answerText: "Incomplete explanation",
				isCorrect: false,
			});

			// Call generateChapterReview
			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const caller = chaptersRouter.createCaller({
				session: { userId: user.id },
			});

			const result = await caller.generateChapterReview({
				titleSlug: "test-title",
				chapterSlug: "test-chapter",
			});

			expect(result).toHaveProperty("reviewEvalId");

			// Verify the review evaluation was created correctly
			const reviewEval = await testDb
				.selectFrom("evaluations")
				.selectAll()
				.where("id", "=", result.reviewEvalId)
				.executeTakeFirstOrThrow();

			expect(reviewEval.loId).toBeNull(); // Chapter reviews have null loId
			expect(reviewEval.chapterId).toBe(chapter.id);
			expect(reviewEval.userId).toBe(user.id);
			expect(reviewEval.lesson).toBe("Chapter review lesson covering all gaps");
			expect(reviewEval.overallGap).toBe(
				"Student needs reinforcement in areas X and Y",
			);
			expect(reviewEval.completedAt).toBeNull(); // Not completed yet

			// Verify questions were created
			const questions = await testDb
				.selectFrom("questions")
				.selectAll()
				.where("evalId", "=", result.reviewEvalId)
				.orderBy("num")
				.execute();

			expect(questions).toHaveLength(2);
			expect(questions[0].text).toBe("Review question 1");
			expect(questions[0].correctOption).toBe(2);
			expect(questions[0].loId).toBeNull(); // Review questions don't have loId
			expect(questions[1].text).toBe("Review question 2");
			expect(questions[1].correctOption).toBe(0);

			// Verify AI was called with correct context
			expect(mockOpenAI).toHaveBeenCalledWith(
				expect.objectContaining({
					input: expect.objectContaining({
						loKnowledgeGaps: expect.stringContaining("LO 1: Needs work on concept A"),
						incorrectAnswers: expect.stringContaining("Question about concept A"),
					}),
				}),
			);
		});

		it("should throw error if no completed learning objectives found", async () => {
			const user = await createTestUser();
			const title = await createTestTitle({ slug: "test-title" });
			const chapter = await createTestChapter(title.id, {
				slug: "test-chapter",
			});

			// Create LO but don't complete it
			await createTestLearningObjective(chapter.id);

			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const caller = chaptersRouter.createCaller({
				session: { userId: user.id },
			});

			await expect(
				caller.generateChapterReview({
					titleSlug: "test-title",
					chapterSlug: "test-chapter",
				}),
			).rejects.toThrow("No completed learning objectives found");
		});

		it("should aggregate knowledge gaps from all completed LO evaluations", async () => {
			const { openai } = await import("../../../src/lib/openai/common");
			const mockOpenAI = vi.mocked(openai.responses.parse);
			mockOpenAI.mockResolvedValue({
				output_parsed: {
					lesson: "Comprehensive review",
					overallGap: "Multiple gaps identified",
					multipleChoiceQuestions: [
						{
							text: "Review",
							options: ["A", "B"],
							correctOption: 0,
						},
					],
				},
			} as any);

			const user = await createTestUser();
			const title = await createTestTitle({ slug: "test-title" });
			const chapter = await createTestChapter(title.id, {
				slug: "test-chapter",
			});

			// Create 3 LOs with different knowledge gaps
			const lo1 = await createTestLearningObjective(chapter.id, {
				name: "First LO",
			});
			const lo2 = await createTestLearningObjective(chapter.id, {
				name: "Second LO",
			});
			const lo3 = await createTestLearningObjective(chapter.id, {
				name: "Third LO",
			});

			await createTestEvaluation(user.id, lo1.id, {
				knowledgeGap: "Gap in area 1",
				completedAt: new Date(),
			});
			await createTestEvaluation(user.id, lo2.id, {
				knowledgeGap: "Gap in area 2",
				completedAt: new Date(),
			});
			await createTestEvaluation(user.id, lo3.id, {
				knowledgeGap: null, // No gap identified
				completedAt: new Date(),
			});

			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const caller = chaptersRouter.createCaller({
				session: { userId: user.id },
			});

			await caller.generateChapterReview({
				titleSlug: "test-title",
				chapterSlug: "test-chapter",
			});

			// Verify AI was called with all knowledge gaps
			expect(mockOpenAI).toHaveBeenCalledWith(
				expect.objectContaining({
					input: expect.objectContaining({
						loKnowledgeGaps: expect.stringMatching(
							/First LO:.*Gap in area 1.*Second LO:.*Gap in area 2.*Third LO:.*No specific gaps/s,
						),
					}),
				}),
			);
		});

		it("should include all incorrect answers from all evaluations", async () => {
			const { openai } = await import("../../../src/lib/openai/common");
			const mockOpenAI = vi.mocked(openai.responses.parse);
			mockOpenAI.mockResolvedValue({
				output_parsed: {
					lesson: "Review",
					overallGap: "Gaps",
					multipleChoiceQuestions: [
						{
							text: "Q",
							options: ["A"],
							correctOption: 0,
						},
					],
				},
			} as any);

			const user = await createTestUser();
			const title = await createTestTitle({ slug: "test-title" });
			const chapter = await createTestChapter(title.id, {
				slug: "test-chapter",
			});

			const lo = await createTestLearningObjective(chapter.id);
			const eval1 = await createTestEvaluation(user.id, lo.id, {
				completedAt: new Date(),
			});

			// Create mix of correct and incorrect answers
			const q1 = await createTestQuestion(eval1.id, {
				type: "multiple_choice",
				text: "MC question",
			});
			const q2 = await createTestQuestion(eval1.id, {
				type: "short_answer",
				text: "SA question",
			});
			const q3 = await createTestQuestion(eval1.id, {
				type: "multiple_choice",
				text: "Another MC",
			});

			await createTestAnswer(q1.id, user.id, {
				isCorrect: false,
			});
			await createTestAnswer(q2.id, user.id, {
				answerText: "Wrong short answer",
				isCorrect: false,
			});
			await createTestAnswer(q3.id, user.id, {
				isCorrect: true,
			});

			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const caller = chaptersRouter.createCaller({
				session: { userId: user.id },
			});

			await caller.generateChapterReview({
				titleSlug: "test-title",
				chapterSlug: "test-chapter",
			});

			// Verify only incorrect answers were included
			const callArgs = mockOpenAI.mock.calls[0][0];
			expect(callArgs.input.incorrectAnswers).toContain("MC question");
			expect(callArgs.input.incorrectAnswers).toContain("SA question");
			expect(callArgs.input.incorrectAnswers).toContain(
				"Wrong short answer",
			);
			expect(callArgs.input.incorrectAnswers).not.toContain("Another MC");
		});
	});

	describe("getReviewQuestions", () => {
		it("should return chapter review questions for display", async () => {
			const user = await createTestUser();
			const title = await createTestTitle({ slug: "test-title" });
			const chapter = await createTestChapter(title.id, {
				slug: "test-chapter",
				name: "Test Chapter",
				num: 5,
			});

			// Create a chapter review evaluation
			const reviewEval = await createTestEvaluation(user.id, null, {
				chapterId: chapter.id,
				lesson: "Review lesson content",
				knowledgeGap: "Overall gaps to address",
				completedAt: null,
			});

			await createTestQuestion(reviewEval.id, {
				loId: null,
				type: "multiple_choice",
				text: "Review question 1",
				options: ["A", "B", "C", "D"],
				correctOption: 1,
				num: 1,
			});

			await createTestQuestion(reviewEval.id, {
				loId: null,
				type: "multiple_choice",
				text: "Review question 2",
				options: ["W", "X", "Y", "Z"],
				correctOption: 3,
				num: 2,
			});

			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const caller = chaptersRouter.createCaller({
				session: { userId: user.id },
			});

			const result = await caller.getReviewQuestions({
				titleSlug: "test-title",
				chapterSlug: "test-chapter",
			});

			expect(result.evalId).toBe(reviewEval.id);
			expect(result.chapter.name).toBe("Test Chapter");
			expect(result.chapter.num).toBe(5);
			expect(result.lesson).toBe("Review lesson content");
			expect(result.knowledgeGap).toBe("Overall gaps to address");
			expect(result.questions).toHaveLength(2);
			expect(result.questions[0].text).toBe("Review question 1");
			expect(result.questions[1].text).toBe("Review question 2");
		});

		it("should throw error if no review evaluation exists", async () => {
			const user = await createTestUser();
			const title = await createTestTitle({ slug: "test-title" });
			await createTestChapter(title.id, { slug: "test-chapter" });

			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const caller = chaptersRouter.createCaller({
				session: { userId: user.id },
			});

			await expect(
				caller.getReviewQuestions({
					titleSlug: "test-title",
					chapterSlug: "test-chapter",
				}),
			).rejects.toThrow("No chapter review found");
		});

		it("should return latest review if multiple exist", async () => {
			const user = await createTestUser();
			const title = await createTestTitle({ slug: "test-title" });
			const chapter = await createTestChapter(title.id, {
				slug: "test-chapter",
			});

			// Create two review evaluations
			await createTestEvaluation(user.id, null, {
				chapterId: chapter.id,
				lesson: "Old review",
			});

			const latestReview = await createTestEvaluation(user.id, null, {
				chapterId: chapter.id,
				lesson: "Latest review",
			});

			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const caller = chaptersRouter.createCaller({
				session: { userId: user.id },
			});

			const result = await caller.getReviewQuestions({
				titleSlug: "test-title",
				chapterSlug: "test-chapter",
			});

			expect(result.evalId).toBe(latestReview.id);
			expect(result.lesson).toBe("Latest review");
		});
	});

	describe("Chapter Review Completion", () => {
		it("should allow completing chapter review evaluation", async () => {
			const { openai } = await import("../../../src/lib/openai/common");
			const mockOpenAI = vi.mocked(openai.responses.parse);
			mockOpenAI.mockResolvedValue({
				output_parsed: {
					knowledgeGap: "Review complete, minor gaps remaining",
				},
			} as any);

			const user = await createTestUser();
			const title = await createTestTitle({ slug: "test-title" });
			const chapter = await createTestChapter(title.id, {
				slug: "test-chapter",
			});

			// Create chapter review evaluation
			const reviewEval = await createTestEvaluation(user.id, null, {
				chapterId: chapter.id,
				lesson: "Review lesson",
			});

			const question = await createTestQuestion(reviewEval.id, {
				loId: null,
				type: "multiple_choice",
				options: ["A", "B"],
				correctOption: 0,
			});

			await createTestAnswer(question.id, user.id, {
				selectedOption: 0,
				isCorrect: true,
			});

			// Submit answers using los router (same endpoint handles both LO and review evals)
			const { losRouter } = await import("../../../src/trpc/los");
			const caller = losRouter.createCaller({
				session: { userId: user.id },
			});

			await caller.submitAnswersForStreaming([
				{ questionId: question.id, answer: "0" },
			]);

			// Verify review evaluation was completed
			const completed = await testDb
				.selectFrom("evaluations")
				.selectAll()
				.where("id", "=", reviewEval.id)
				.executeTakeFirstOrThrow();

			expect(completed.completedAt).not.toBeNull();
			expect(completed.knowledgeGap).toBe(
				"Review complete, minor gaps remaining",
			);
			expect(completed.loId).toBeNull(); // Still null for chapter reviews
			expect(completed.chapterId).toBe(chapter.id);
		});

		it("should not create new lesson when chapter review is completed", async () => {
			const { openai } = await import("../../../src/lib/openai/common");
			const mockOpenAI = vi.mocked(openai.responses.parse);
			mockOpenAI.mockResolvedValue({
				output_parsed: {
					knowledgeGap: "Review done",
				},
			} as any);

			const user = await createTestUser();
			const title = await createTestTitle({ slug: "test-title" });
			const chapter = await createTestChapter(title.id, {
				slug: "test-chapter",
			});

			const reviewEval = await createTestEvaluation(user.id, null, {
				chapterId: chapter.id,
			});

			const question = await createTestQuestion(reviewEval.id, {
				loId: null,
				type: "multiple_choice",
				options: ["A", "B"],
				correctOption: 0,
			});

			await createTestAnswer(question.id, user.id, {
				selectedOption: 1,
				isCorrect: false,
			});

			const { losRouter } = await import("../../../src/trpc/los");
			const caller = losRouter.createCaller({
				session: { userId: user.id },
			});

			await caller.submitAnswersForStreaming([
				{ questionId: question.id, answer: "1" },
			]);

			// Verify only one evaluation exists for this chapter review (no new lesson created)
			const evals = await testDb
				.selectFrom("evaluations")
				.selectAll()
				.where("chapterId", "=", chapter.id)
				.where("loId", "is", null)
				.where("userId", "=", user.id)
				.execute();

			expect(evals).toHaveLength(1);
			expect(evals[0].id).toBe(reviewEval.id);
		});
	});
});
