import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createChapterReviewEvaluation,
	createTestAnalyticsEvent,
	createTestAnswer,
	createTestChapter,
	createTestEvaluation,
	createTestLearningObjective,
	createTestQuestion,
	createTestSession,
	createTestTitle,
	createTestUser,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { testDb } from "../../db/test-db";
import { mockSession } from "./utils";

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

// mock pgBoss
const queueEvaluationKnowledgeGapJob = vi.fn();
vi.mock("../../../src/workers/pgBoss", () => ({
	getBoss: vi.fn(),
	queueFeedbackJob: vi.fn(),
	queueLessonsJob: vi.fn(),
	queueEvaluationKnowledgeGapJob,
	findActiveLessonsJob: vi.fn(),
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
			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));
			const chapter = await createTestChapter(title.id);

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

			await createTestAnswer(q1.id, user.id, {
				selectedOption: 1,
				isCorrect: false,
			});

			// Call generateChapterReview
			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const caller = chaptersRouter.createCaller({
				session: { userId: user.id },
			});

			const result = await caller.generateChapterReview({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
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

			// Verify AI was called with correct context
			expect(mockOpenAI).toHaveBeenCalledWith(
				expect.objectContaining({
					input: expect.stringContaining("LO 1: Needs work on concept A"),
				}),
			);

			// Verify AI was called with correct context
			expect(mockOpenAI).toHaveBeenCalledWith(
				expect.objectContaining({
					input: expect.stringContaining("Question about concept A"),
				}),
			);
		});

		it("should throw error if no completed learning objectives found", async () => {
			const user = await createTestUser();
			const title = await createTestTitle({ slug: "test-title" });
			const chapter = await createTestChapter(title.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			// Create LO but don't complete it
			await createTestLearningObjective(chapter.id);

			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const caller = chaptersRouter.createCaller({
				session: { userId: user.id },
			});

			await expect(
				caller.generateChapterReview({
					titleSlug: title.slug,
					chapterSlug: chapter.slug,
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
			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));
			const chapter = await createTestChapter(title.id);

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
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
			});

			// Verify AI was called with all knowledge gaps
			expect(mockOpenAI).toHaveBeenCalledWith(
				expect.objectContaining({
					input: expect.stringMatching(/First LO: Gap in area 1/),
				}),
			);
			expect(mockOpenAI).toHaveBeenCalledWith(
				expect.objectContaining({
					input: expect.stringMatching(/Second LO: Gap in area 2/),
				}),
			);
			expect(mockOpenAI).toHaveBeenCalledWith(
				expect.objectContaining({
					input: expect.stringMatching(/Third LO: No specific gaps/),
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
			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));
			const chapter = await createTestChapter(title.id);

			const lo = await createTestLearningObjective(chapter.id);
			const eval1 = await createTestEvaluation(user.id, lo.id, {
				completedAt: new Date(),
			});

			// Create mix of correct and incorrect answers
			const q1 = await createTestQuestion(eval1.id, {
				type: "multiple_choice",
				text: "MC question",
			});
			await createTestAnswer(q1.id, user.id, {
				selectedOption: 1,
				isCorrect: false,
			});

			const q3 = await createTestQuestion(eval1.id, {
				type: "multiple_choice",
				text: "Another MC",
			});
			await createTestAnswer(q3.id, user.id, {
				selectedOption: 0,
				isCorrect: true,
			});

			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const caller = chaptersRouter.createCaller({
				session: { userId: user.id },
			});

			await caller.generateChapterReview({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
			});

			// Verify only incorrect answers were included
			const callArgs = mockOpenAI.mock.calls[0][0];
			expect(callArgs?.input).not.toBeUndefined();
			expect(callArgs?.input).toContain("Question: MC question");
			expect(callArgs?.input).not.toContain("Question: Another MC");
		});

		it("should reuse existing unfinished chapter review instead of creating new one", async () => {
			const user = await createTestUser();
			const title = await createTestTitle({ slug: "test-title" });
			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));
			const chapter = await createTestChapter(title.id);

			// Create completed LO evaluation
			const lo = await createTestLearningObjective(chapter.id);
			await createTestEvaluation(user.id, lo.id, {
				completedAt: new Date(),
			});

			// Create an unfinished chapter review evaluation
			const existingReviewEval = await createChapterReviewEvaluation(
				user.id,
				chapter.id,
				{
					lesson: "Existing review lesson",
					knowledgeGap: "Existing gap",
					completedAt: null, // Not completed
				},
			);

			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const caller = chaptersRouter.createCaller({
				session: { userId: user.id },
			});

			const result = await caller.generateChapterReview({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
			});

			// Should return the existing review evaluation ID
			expect(result.reviewEvalId).toBe(existingReviewEval.id);

			// Verify no new evaluation was created
			const allReviews = await testDb
				.selectFrom("evaluations")
				.selectAll()
				.where("chapterId", "=", chapter.id)
				.where("loId", "is", null)
				.where("userId", "=", user.id)
				.execute();

			expect(allReviews).toHaveLength(1);
			expect(allReviews[0].id).toBe(existingReviewEval.id);
		});

		it("should create new chapter review if previous one is completed", async () => {
			const { openai } = await import("../../../src/lib/openai/common");
			const mockOpenAI = vi.mocked(openai.responses.parse);
			mockOpenAI.mockResolvedValue({
				output_parsed: {
					lesson: "New review lesson",
					overallGap: "New gap",
					multipleChoiceQuestions: [
						{
							text: "New question",
							options: ["A", "B"],
							correctOption: 0,
						},
					],
				},
			} as any);

			const user = await createTestUser();
			const title = await createTestTitle({ slug: "test-title" });
			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));
			const chapter = await createTestChapter(title.id);

			// Create completed LO evaluation
			const lo = await createTestLearningObjective(chapter.id);
			await createTestEvaluation(user.id, lo.id, {
				completedAt: new Date(),
			});

			// Create a completed chapter review evaluation
			const completedReviewEval = await createChapterReviewEvaluation(
				user.id,
				chapter.id,
				{
					lesson: "Old review lesson",
					knowledgeGap: "Old gap",
					completedAt: new Date(), // Completed
				},
			);

			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const caller = chaptersRouter.createCaller({
				session: { userId: user.id },
			});

			const result = await caller.generateChapterReview({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
			});

			// Should return a new review evaluation ID
			expect(result.reviewEvalId).not.toBe(completedReviewEval.id);

			// Verify new evaluation was created
			const newReview = await testDb
				.selectFrom("evaluations")
				.selectAll()
				.where("id", "=", result.reviewEvalId)
				.executeTakeFirstOrThrow();

			expect(newReview.chapterId).toBe(chapter.id);
			expect(newReview.loId).toBeNull();
			expect(newReview.userId).toBe(user.id);
			expect(newReview.lesson).toBe("New review lesson");
			expect(newReview.completedAt).toBeNull();

			// Verify both reviews exist
			const allReviews = await testDb
				.selectFrom("evaluations")
				.selectAll()
				.where("chapterId", "=", chapter.id)
				.where("loId", "is", null)
				.where("userId", "=", user.id)
				.execute();

			expect(allReviews).toHaveLength(2);
		});

		it("should create new chapter review if no previous review exists", async () => {
			const { openai } = await import("../../../src/lib/openai/common");
			const mockOpenAI = vi.mocked(openai.responses.parse);
			mockOpenAI.mockResolvedValue({
				output_parsed: {
					lesson: "First review lesson",
					overallGap: "First gap",
					multipleChoiceQuestions: [
						{
							text: "First question",
							options: ["A", "B"],
							correctOption: 0,
						},
					],
				},
			} as any);

			const user = await createTestUser();
			const title = await createTestTitle({ slug: "test-title" });
			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));
			const chapter = await createTestChapter(title.id);

			// Create completed LO evaluation
			const lo = await createTestLearningObjective(chapter.id);
			await createTestEvaluation(user.id, lo.id, {
				completedAt: new Date(),
			});

			// No existing chapter review

			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const caller = chaptersRouter.createCaller({
				session: { userId: user.id },
			});

			const result = await caller.generateChapterReview({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
			});

			// Should create a new review evaluation
			expect(result.reviewEvalId).toBeDefined();

			// Verify the new review was created
			const newReview = await testDb
				.selectFrom("evaluations")
				.selectAll()
				.where("id", "=", result.reviewEvalId)
				.executeTakeFirstOrThrow();

			expect(newReview.chapterId).toBe(chapter.id);
			expect(newReview.loId).toBeNull();
			expect(newReview.userId).toBe(user.id);
			expect(newReview.lesson).toBe("First review lesson");
			expect(newReview.completedAt).toBeNull();
		});

		it("should include lesson click analytics in AI context", async () => {
			const { openai } = await import("../../../src/lib/openai/common");
			const mockOpenAI = vi.mocked(openai.responses.parse);
			mockOpenAI.mockResolvedValue({
				output_parsed: {
					lesson: "Review lesson with lesson click context",
					overallGap: "Gaps identified from clicks and answers",
					multipleChoiceQuestions: [
						{
							text: "Question based on lesson clicks",
							options: ["A", "B", "C", "D"],
							correctOption: 1,
						},
					],
				},
			} as any);

			const user = await createTestUser();
			const title = await createTestTitle({ slug: "test-title" });
			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));
			const chapter = await createTestChapter(title.id);

			// Create 2 learning objectives
			const lo1 = await createTestLearningObjective(chapter.id, {
				name: "IAM Users",
				slug: "iam-users",
			});
			const lo2 = await createTestLearningObjective(chapter.id, {
				name: "IAM Policies",
				slug: "iam-policies",
			});

			// Complete evaluations for both LOs
			const eval1 = await createTestEvaluation(user.id, lo1.id, {
				knowledgeGap: "Needs work on user permissions",
				completedAt: new Date(),
			});
			const eval2 = await createTestEvaluation(user.id, lo2.id, {
				knowledgeGap: "Needs work on policy syntax",
				completedAt: new Date(),
			});

			// Add incorrect answers
			const q1 = await createTestQuestion(eval1.id, {
				type: "multiple_choice",
				text: "Question about IAM users",
			});
			await createTestAnswer(q1.id, user.id, {
				selectedOption: 1,
				isCorrect: false,
			});

			// Create lesson click analytics events
			await createTestAnalyticsEvent(user.id, {
				eventType: "lesson_clicked",
				metadata: {
					titleSlug: title.slug,
					chapterSlug: chapter.slug,
					loSlug: lo1.slug,
					isReview: false,
					fromQuestion: 2, // Question 3 (zero-indexed)
				},
				processed: false,
			});

			await createTestAnalyticsEvent(user.id, {
				eventType: "lesson_clicked",
				metadata: {
					titleSlug: title.slug,
					chapterSlug: chapter.slug,
					loSlug: lo2.slug,
					isReview: false,
					fromQuestion: 0, // Question 1 (zero-indexed)
				},
				processed: false,
			});

			// Create a lesson click event from a different chapter (should not be included)
			const otherChapter = await createTestChapter(title.id, {
				slug: "other-chapter",
			});
			await createTestAnalyticsEvent(user.id, {
				eventType: "lesson_clicked",
				metadata: {
					titleSlug: title.slug,
					chapterSlug: otherChapter.slug,
					loSlug: "other-lo",
					isReview: false,
					fromQuestion: 1,
				},
				processed: false,
			});

			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const caller = chaptersRouter.createCaller({
				session: { userId: user.id },
			});

			await caller.generateChapterReview({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
			});

			// Verify AI was called with lesson click patterns
			expect(mockOpenAI).toHaveBeenCalledWith(
				expect.objectContaining({
					input: expect.stringMatching(
						/Learning objective "iam-users": Student clicked back to lesson while on question 3/,
					),
				}),
			);

			expect(mockOpenAI).toHaveBeenCalledWith(
				expect.objectContaining({
					input: expect.stringMatching(
						/Learning objective "iam-policies": Student clicked back to lesson while on question 1/,
					),
				}),
			);

			// Verify lesson clicks from other chapter were not included
			const callArgs = mockOpenAI.mock.calls[0][0];
			expect(callArgs?.input).not.toContain("other-chapter");
			expect(callArgs?.input).not.toContain("other-lo");

			// Verify AI was also called with incorrect answers (most important)
			expect(mockOpenAI).toHaveBeenCalledWith(
				expect.objectContaining({
					input: expect.stringContaining("Question about IAM users"),
				}),
			);

			// Verify both knowledge gaps and lesson clicks are in the same call
			expect(mockOpenAI).toHaveBeenCalledWith(
				expect.objectContaining({
					input: expect.stringMatching(/Needs work on user permissions/),
				}),
			);
		});

		it("should handle chapter review generation when no lesson clicks exist", async () => {
			const { openai } = await import("../../../src/lib/openai/common");
			const mockOpenAI = vi.mocked(openai.responses.parse);
			mockOpenAI.mockResolvedValue({
				output_parsed: {
					lesson: "Review without lesson clicks",
					overallGap: "Knowledge gaps",
					multipleChoiceQuestions: [
						{
							text: "Review question",
							options: ["A", "B"],
							correctOption: 0,
						},
					],
				},
			} as any);

			const user = await createTestUser();
			const title = await createTestTitle({ slug: "test-title" });
			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));
			const chapter = await createTestChapter(title.id);

			const lo = await createTestLearningObjective(chapter.id);
			await createTestEvaluation(user.id, lo.id, {
				knowledgeGap: "Some gap",
				completedAt: new Date(),
			});

			// No lesson click events created

			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const caller = chaptersRouter.createCaller({
				session: { userId: user.id },
			});

			await caller.generateChapterReview({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
			});

			// Verify AI was called with placeholder text for lesson clicks
			expect(mockOpenAI).toHaveBeenCalledWith(
				expect.objectContaining({
					input: expect.stringContaining(
						"No lesson click patterns recorded",
					),
				}),
			);
		});
	});

	describe("getReviewQuestions", () => {
		it("should return chapter review questions for display", async () => {
			const user = await createTestUser();
			const title = await createTestTitle({ slug: "test-title" });
			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));
			const chapter = await createTestChapter(title.id, { num: 5 });

			// Create a chapter review evaluation
			const reviewEval = await createChapterReviewEvaluation(
				user.id,
				chapter.id,
				{
					lesson: "Review lesson content",
					knowledgeGap: "Overall gaps to address",
					completedAt: null,
				},
			);

			const q1 = await createTestQuestion(reviewEval.id, {
				type: "multiple_choice",
				text: "Review question 1",
				options: ["A", "B", "C", "D"],
				correctOption: 1,
				num: 1,
			});

			const q2 = await createTestQuestion(reviewEval.id, {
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
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
			});

			expect(result.evalId).toBe(reviewEval.id);
			expect(result.chapter.name).toBe(chapter.name);
			expect(result.chapter.num).toBe(5);
			expect(result.lesson).toBe(reviewEval.lesson);
			expect(result.knowledgeGap).toBe(reviewEval.knowledgeGap);
			expect(result.questions).toHaveLength(2);
			expect(result.questions[0].text).toBe(q1.text);
			expect(result.questions[1].text).toBe(q2.text);
		});

		it("should throw error if no review evaluation exists", async () => {
			const user = await createTestUser();
			const title = await createTestTitle({ slug: "test-title" });
			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));
			const chapter = await createTestChapter(title.id);

			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const caller = chaptersRouter.createCaller({
				session: { userId: user.id },
			});

			await expect(
				caller.getReviewQuestions({
					titleSlug: title.slug,
					chapterSlug: chapter.slug,
				}),
			).rejects.toThrow("No chapter review found");
		});

		it("should return latest review if multiple exist", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));
			const chapter = await createTestChapter(title.id);

			// Create two review evaluations
			await createChapterReviewEvaluation(user.id, chapter.id, {
				lesson: "Old review",
			});

			const latestReview = await createChapterReviewEvaluation(
				user.id,
				chapter.id,
				{ lesson: "Latest review" },
			);

			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const caller = chaptersRouter.createCaller({
				session: { userId: user.id },
			});

			const result = await caller.getReviewQuestions({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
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
			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));
			const chapter = await createTestChapter(title.id);

			// Create chapter review evaluation
			const reviewEval = await createChapterReviewEvaluation(
				user.id,
				chapter.id,
				{ lesson: "Review lesson" },
			);

			const question = await createTestQuestion(reviewEval.id, {
				type: "multiple_choice",
				options: ["A", "B"],
				correctOption: 0,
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

			expect(queueEvaluationKnowledgeGapJob).toBeCalled();
			expect(completed.completedAt).not.toBeNull();
			expect(completed.loId).toBeNull();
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
			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const title = await createTestTitle({ slug: "test-title" });
			const chapter = await createTestChapter(title.id);

			const reviewEval = await createChapterReviewEvaluation(
				user.id,
				chapter.id,
			);

			const question = await createTestQuestion(reviewEval.id, {
				type: "multiple_choice",
				options: ["A", "B"],
				correctOption: 0,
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
