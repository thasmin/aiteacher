import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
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

// Mock analytics
vi.mock("../../../src/lib/analytics", () => ({
	trackAnalytics: vi.fn(),
}));

// Mock pgBoss
vi.mock("../../../src/workers/pgBoss", () => ({
	findActiveLessonsJob: vi.fn(),
	findJob: vi.fn(),
	queueFeedbackJob: vi.fn(),
	queueLessonsJob: vi.fn(),
}));

// Mock Bugsnag
vi.mock("../../../postgres/utils", () => ({
	startBugsnag: vi.fn(),
	notifyBugsnag: vi.fn(),
	logError: vi.fn(),
	log: vi.fn(),
}));

describe("LOs Router", () => {
	let mockTrackAnalytics: any;
	let mockQueueFeedbackJob: any;
	let mockQueueLessonsJob: any;
	let mockFindActiveLessonsJob: any;
	let mockFindJob: any;

	beforeAll(async () => {
		await setupTestDatabase();
		// Get the mocked functions after modules are loaded
		const analyticsModule = await import("../../../src/lib/analytics");
		mockTrackAnalytics = vi.mocked(analyticsModule.trackAnalytics);

		const pgBossModule = await import("../../../src/workers/pgBoss");
		mockQueueFeedbackJob = vi.mocked(pgBossModule.queueFeedbackJob);
		mockQueueLessonsJob = vi.mocked(pgBossModule.queueLessonsJob);
		mockFindActiveLessonsJob = vi.mocked(pgBossModule.findActiveLessonsJob);
		mockFindJob = vi.mocked(pgBossModule.findJob);
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("questions - Question Loading", () => {
		it("should throw NOT_FOUND when learning objective does not exist", async () => {
			const { losRouter } = await import("../../../src/trpc/los");
			const user = await createTestUser();

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			await expect(
				caller.questions({
					titleSlug: "non-existent",
					chapterSlug: "non-existent",
					loSlug: "non-existent",
				}),
			).rejects.toThrow("Learning Objective not found");
		});

		it("should create evaluation from default content when no evaluation exists", async () => {
			const { losRouter } = await import("../../../src/trpc/los");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id, {
				defaultLesson: "This is the default lesson content",
			});

			// Create default question using createTestQuestion which adds loId
			await testDb
				.insertInto("questions")
				.values({
					loId: lo.id,
					text: "What is the capital of France?",
					type: "short_answer",
					options: null,
					correctOption: null,
					num: 1,
				})
				.execute();

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			const result = await caller.questions({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
				loSlug: lo.slug,
			});

			expect(result.isPersonalized).toBe(false);
			expect(result.lo.lesson).toBe("This is the default lesson content");
			expect(result.questions).toHaveLength(1);
			expect(result.questions[0].text).toBe("What is the capital of France?");

			// Verify evaluation was created
			const evaluation = await testDb
				.selectFrom("evaluations")
				.selectAll()
				.where("userId", "=", user.id)
				.where("loId", "=", lo.id)
				.executeTakeFirst();

			expect(evaluation).toBeDefined();
			expect(evaluation?.lesson).toBe("This is the default lesson content");
		});

		it("should throw NOT_FOUND when no default content and no evaluation", async () => {
			const { losRouter } = await import("../../../src/trpc/los");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			await expect(
				caller.questions({
					titleSlug: title.slug,
					chapterSlug: chapter.slug,
					loSlug: lo.slug,
				}),
			).rejects.toThrow("No default content found");
		});

		it("should track lesson_started and title_started analytics", async () => {
			const { losRouter } = await import("../../../src/trpc/los");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			// Set up default content
			await testDb
				.updateTable("learningObjectives")
				.set({ defaultLesson: "Test lesson" })
				.where("id", "=", lo.id)
				.execute();

			await testDb
				.insertInto("questions")
				.values({
					loId: lo.id,
					text: "Test question?",
					type: "short_answer",
					options: null,
					correctOption: null,
					num: 1,
				})
				.execute();

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			await caller.questions({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
				loSlug: lo.slug,
			});

			expect(mockTrackAnalytics).toHaveBeenCalledWith(
				"lesson_started",
				user.id,
				expect.objectContaining({
					loId: lo.id,
					chapterId: chapter.id,
					titleId: title.id,
					isPersonalized: false,
				}),
			);

			expect(mockTrackAnalytics).toHaveBeenCalledWith(
				"title_started",
				user.id,
				{
					titleId: title.id,
				},
			);
		});

		it("should not track title_started if user has previous activity", async () => {
			const { losRouter } = await import("../../../src/trpc/los");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo1 = await createTestLearningObjective(chapter.id);
			const lo2 = await createTestLearningObjective(chapter.id);

			// Create previous evaluation
			await createTestEvaluation(user.id, lo1.id, {
				lesson: "Previous lesson",
				gradedAt: new Date(),
			});

			// Set up default content for second LO
			await testDb
				.updateTable("learningObjectives")
				.set({ defaultLesson: "Test lesson" })
				.where("id", "=", lo2.id)
				.execute();

			await testDb
				.insertInto("questions")
				.values({
					loId: lo2.id,
					text: "Test question?",
					type: "short_answer",
					options: null,
					correctOption: null,
					num: 1,
				})
				.execute();

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			await caller.questions({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
				loSlug: lo2.slug,
			});

			// Should have called lesson_started but NOT title_started
			expect(mockTrackAnalytics).toHaveBeenCalledWith(
				"lesson_started",
				expect.anything(),
				expect.anything(),
			);
			expect(mockTrackAnalytics).not.toHaveBeenCalledWith(
				"title_started",
				expect.anything(),
				expect.anything(),
			);
		});

		it("should return existing evaluation with unanswered questions", async () => {
			const { losRouter } = await import("../../../src/trpc/los");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			// Create evaluation with questions
			const evaluation = await createTestEvaluation(user.id, lo.id, {
				lesson: "Existing lesson",
			});

			await createTestQuestion(evaluation.id, {
				text: "Question 1",
				type: "short_answer",
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			const result = await caller.questions({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
				loSlug: lo.slug,
			});

			expect(result.lo.lesson).toBe("Existing lesson");
			expect(result.questions).toHaveLength(1);
			expect(result.questions[0].text).toBe("Question 1");
		});

		it("should poll for lesson generation when evaluation exists without lesson", async () => {
			const { losRouter } = await import("../../../src/trpc/los");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			// Create evaluation without lesson (being generated)
			const evaluation = await createTestEvaluation(user.id, lo.id);

			// Mock job polling - job exists and completes
			mockFindActiveLessonsJob.mockResolvedValue({ id: "job-123" });
			mockFindJob
				.mockResolvedValueOnce({ state: "active" }) // First poll: still active
				.mockResolvedValueOnce({ state: "completed" }); // Second poll: completed

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			// Update evaluation with lesson after "job completes"
			setTimeout(async () => {
				await testDb
					.updateTable("evaluations")
					.set({ lesson: "Generated lesson content" })
					.where("id", "=", evaluation.id)
					.execute();
			}, 100);

			const result = await caller.questions({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
				loSlug: lo.slug,
			});

			expect(result.isPersonalized).toBe(true);
			expect(result.lo.lesson).toBe("Generated lesson content");
			expect(result.questions).toHaveLength(0);
			expect(mockFindActiveLessonsJob).toHaveBeenCalledWith(lo.id, user.id);
			expect(mockFindJob).toHaveBeenCalledWith("job-123");
		});
	});

	describe("answers - Answer Retrieval", () => {
		it("should return answers for learning objective", async () => {
			const { losRouter } = await import("../../../src/trpc/los");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const evaluation = await createTestEvaluation(user.id, lo.id, {
				lesson: "Test lesson",
				gradedAt: new Date(),
			});

			const question = await createTestQuestion(evaluation.id, {
				text: "Test question",
				type: "multiple_choice",
				options: ["A", "B", "C"],
				correctOption: 1,
			});

			// Create answer
			await testDb
				.insertInto("answers")
				.values({
					questionId: question.id,
					userId: user.id,
					selectedOption: 1,
					isCorrect: true,
					isComplete: true,
					score: 100,
					feedback: "Correct!",
				})
				.execute();

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			const result = await caller.answers({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
				loSlug: lo.slug,
			});

			expect(result.lo.id).toBe(lo.id);
			expect(result.questions).toHaveLength(1);
			expect(result.questions[0].isCorrect).toBe(true);
			expect(result.questions[0].score).toBe(100);
			expect(result.questions[0].feedback).toBe("Correct!");
		});

		it("should throw NOT_FOUND when evaluation does not exist", async () => {
			const { losRouter } = await import("../../../src/trpc/los");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			await expect(
				caller.answers({
					titleSlug: title.slug,
					chapterSlug: chapter.slug,
					loSlug: lo.slug,
				}),
			).rejects.toThrow("Evaluation not found");
		});
	});

	describe("submitAnswersForStreaming - Answer Submission", () => {
		it("should submit answers and queue feedback job", async () => {
			const { losRouter } = await import("../../../src/trpc/los");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const evaluation = await createTestEvaluation(user.id, lo.id, {
				lesson: "Test lesson",
			});

			const question1 = await createTestQuestion(evaluation.id, {
				text: "Question 1",
				type: "short_answer",
			});

			const question2 = await createTestQuestion(evaluation.id, {
				text: "Question 2",
				type: "multiple_choice",
				options: ["A", "B", "C"],
				correctOption: 1,
			});

			mockQueueFeedbackJob.mockResolvedValue("job-id");

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			const result = await caller.submitAnswersForStreaming([
				{ questionId: question1.id, answer: "My answer" },
				{ questionId: question2.id, answer: "1" },
			]);

			expect(result.evalId).toBe(evaluation.id);
			expect(result.answerIds).toHaveLength(2);
			expect(mockQueueFeedbackJob).toHaveBeenCalledWith(
				evaluation.id,
				expect.any(Array),
				user.id,
			);

			// Verify evaluation was marked as graded
			const updatedEval = await testDb
				.selectFrom("evaluations")
				.select("gradedAt")
				.where("id", "=", evaluation.id)
				.executeTakeFirst();

			expect(updatedEval?.gradedAt).not.toBeNull();
		});

		it("should mark multiple choice answers as correct/incorrect", async () => {
			const { losRouter } = await import("../../../src/trpc/los");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const evaluation = await createTestEvaluation(user.id, lo.id, {
				lesson: "Test lesson",
			});

			const question = await createTestQuestion(evaluation.id, {
				text: "Test question",
				type: "multiple_choice",
				options: ["A", "B", "C"],
				correctOption: 1,
			});

			mockQueueFeedbackJob.mockResolvedValue("job-id");

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			await caller.submitAnswersForStreaming([
				{ questionId: question.id, answer: "1" },
			]);

			// Verify answer was marked as correct
			const answer = await testDb
				.selectFrom("answers")
				.selectAll()
				.where("questionId", "=", question.id)
				.executeTakeFirst();

			expect(answer?.isCorrect).toBe(true);
			expect(answer?.isComplete).toBe(true);
			expect(answer?.selectedOption).toBe(1);
		});

		it("should queue lessons job when answers are incorrect", async () => {
			const { losRouter } = await import("../../../src/trpc/los");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const evaluation = await createTestEvaluation(user.id, lo.id, {
				lesson: "Test lesson",
			});

			const question = await createTestQuestion(evaluation.id, {
				text: "Test question",
				type: "multiple_choice",
				options: ["A", "B", "C"],
				correctOption: 1,
			});

			mockQueueFeedbackJob.mockResolvedValue("job-id");
			mockQueueLessonsJob.mockResolvedValue("lessons-job-id");

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			// Submit incorrect answer
			await caller.submitAnswersForStreaming([
				{ questionId: question.id, answer: "0" },
			]);

			expect(mockQueueLessonsJob).toHaveBeenCalledWith(lo.id, user.id);
		});

		it("should not queue lessons job when all answers are correct", async () => {
			const { losRouter } = await import("../../../src/trpc/los");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const evaluation = await createTestEvaluation(user.id, lo.id, {
				lesson: "Test lesson",
			});

			const question = await createTestQuestion(evaluation.id, {
				text: "Test question",
				type: "multiple_choice",
				options: ["A", "B", "C"],
				correctOption: 1,
			});

			mockQueueFeedbackJob.mockResolvedValue("job-id");

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			// Submit correct answer
			await caller.submitAnswersForStreaming([
				{ questionId: question.id, answer: "1" },
			]);

			expect(mockQueueLessonsJob).not.toHaveBeenCalled();
		});

		it("should throw BAD_REQUEST when questions are from different evaluations", async () => {
			const { losRouter } = await import("../../../src/trpc/los");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo1 = await createTestLearningObjective(chapter.id);
			const lo2 = await createTestLearningObjective(chapter.id);

			const evaluation1 = await createTestEvaluation(user.id, lo1.id, {
				lesson: "Test lesson 1",
			});

			const evaluation2 = await createTestEvaluation(user.id, lo2.id, {
				lesson: "Test lesson 2",
			});

			const question1 = await createTestQuestion(evaluation1.id);
			const question2 = await createTestQuestion(evaluation2.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			await expect(
				caller.submitAnswersForStreaming([
					{ questionId: question1.id, answer: "Answer 1" },
					{ questionId: question2.id, answer: "Answer 2" },
				]),
			).rejects.toThrow("All questions must be part of the same evaluation");
		});

		it("should delete existing answers before creating new ones", async () => {
			const { losRouter } = await import("../../../src/trpc/los");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const evaluation = await createTestEvaluation(user.id, lo.id, {
				lesson: "Test lesson",
			});

			const question = await createTestQuestion(evaluation.id, {
				text: "Test question",
				type: "short_answer",
			});

			// Create initial answer
			await testDb
				.insertInto("answers")
				.values({
					questionId: question.id,
					userId: user.id,
					answerText: "Old answer",
					isComplete: false,
				})
				.execute();

			mockQueueFeedbackJob.mockResolvedValue("job-id");

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			await caller.submitAnswersForStreaming([
				{ questionId: question.id, answer: "New answer" },
			]);

			// Verify only one answer exists
			const answers = await testDb
				.selectFrom("answers")
				.selectAll()
				.where("questionId", "=", question.id)
				.execute();

			expect(answers).toHaveLength(1);
			expect(answers[0].answerText).toBe("New answer");
		});
	});

	describe("getFeedbackStatus - Feedback Polling", () => {
		it("should return feedback status for evaluation", async () => {
			const { losRouter } = await import("../../../src/trpc/los");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const evaluation = await createTestEvaluation(user.id, lo.id, {
				lesson: "Test lesson",
				gradedAt: new Date(),
			});

			await createTestQuestion(evaluation.id, {
				text: "Question 1",
				type: "short_answer",
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			const result = await caller.getFeedbackStatus({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
				loSlug: lo.slug,
			});

			expect(result.lo.id).toBe(lo.id);
			expect(result.evalId).toBe(evaluation.id);
			expect(result.questions).toHaveLength(1);
		});

		it("should throw NOT_FOUND when evaluation does not exist", async () => {
			const { losRouter } = await import("../../../src/trpc/los");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			await expect(
				caller.getFeedbackStatus({
					titleSlug: title.slug,
					chapterSlug: chapter.slug,
					loSlug: lo.slug,
				}),
			).rejects.toThrow("Evaluation not found");
		});
	});
});
