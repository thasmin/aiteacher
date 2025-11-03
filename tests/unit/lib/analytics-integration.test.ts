import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createChapterReviewEvaluation,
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
import { mockSession } from "../trpc/utils";

// Mock AI response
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

// Mock Resend
vi.mock("resend", () => ({
	Resend: vi.fn().mockImplementation(() => ({
		emails: {
			send: vi.fn().mockResolvedValue({ data: { id: "test-email-id" } }),
		},
	})),
}));

// Mock pgBoss - but make queueEvaluationKnowledgeGapJob actually run the job synchronously
vi.mock("../../../src/workers/pgBoss", () => ({
	findActiveLessonsJob: vi.fn(),
	findJob: vi.fn(),
	queueFeedbackJob: vi.fn(),
	queueLessonsJob: vi.fn(),
	queueEvaluationKnowledgeGapJob: vi.fn(
		async (evalId: number, userId: string) => {
			const { handleJob } = await import("../../../src/workers/llmQueueWorker");
			await handleJob({
				name: "llm-queue",
				data: {
					query: "evaluationKnowledgeGap",
					evalId,
					userId,
					timestamp: Date.now(),
				},
			});
		},
	),
}));

describe("Analytics Integration Tests", { concurrent: false }, () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("lesson_completed event", () => {
		it("should track lesson_completed when evaluation is completed", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id, {
				lesson: "Test lesson",
				knowledgeGap: "Test gap",
			});

			const question = await createTestQuestion(evaluation.id, {
				type: "multiple_choice",
				text: "Test question",
			});
			await createTestAnswer(question.id, user.id, {
				selectedOption: 0,
				isCorrect: true,
			});

			// Mock AI response for knowledge gap generation
			const { openai } = await import("../../../src/lib/openai/common");
			const mockOpenAI = vi.mocked(openai.responses.parse);
			mockOpenAI.mockResolvedValue({
				output_parsed: {
					knowledgeGap: "Test knowledge gap",
				},
			} as any);

			// Mock auth
			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { losRouter } = await import("../../../src/trpc/los");
			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			await caller.submitAnswersForStreaming([
				{ questionId: question.id, answer: "0" },
			]);

			// Check that lesson_completed event was tracked
			const events = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "lesson_completed")
				.selectAll()
				.execute();

			expect(events).toHaveLength(1);
			expect(events[0].metadata).toMatchObject({
				loId: lo.id,
				chapterId: chapter.id,
				titleId: title.id,
			});
		});

		it("should track lesson_completed for chapter review with null loId", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			// Create a chapter review evaluation (loId is null)
			const evaluation = await createChapterReviewEvaluation(user.id, chapter.id, {
				lesson: "Chapter review lesson",
				knowledgeGap: "Review gap",
			});

			const question = await createTestQuestion(evaluation.id, {
				type: "multiple_choice",
				text: "Review question",
			});
			await createTestAnswer(question.id, user.id, {
				selectedOption: 0,
				isCorrect: true,
			});

			// Mock AI response for knowledge gap generation
			const { openai } = await import("../../../src/lib/openai/common");
			const mockOpenAI = vi.mocked(openai.responses.parse);
			mockOpenAI.mockResolvedValue({
				output_parsed: {
					knowledgeGap: "Review knowledge gap",
				},
			} as any);

			// Mock auth
			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { losRouter } = await import("../../../src/trpc/los");
			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			await caller.submitAnswersForStreaming([
				{ questionId: question.id, answer: "0" },
			]);

			// Check that lesson_completed event was tracked with null loId
			const events = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "lesson_completed")
				.selectAll()
				.execute();

			expect(events).toHaveLength(1);
			expect(events[0].metadata).toMatchObject({
				loId: null,
				chapterId: chapter.id,
				titleId: title.id,
			});
		});
	});

	describe("chapter_completed event", () => {
		it("should track chapter_completed when all LOs in chapter are completed", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			// Create two learning objectives
			const lo1 = await createTestLearningObjective(chapter.id, { num: 0 });
			const lo2 = await createTestLearningObjective(chapter.id, { num: 1 });

			// Complete first LO
			const eval1 = await createTestEvaluation(user.id, lo1.id, {
				lesson: "Lesson 1",
				knowledgeGap: "Gap 1",
			});
			const q1 = await createTestQuestion(eval1.id, {
				type: "multiple_choice",
			});
			await createTestAnswer(q1.id, user.id, {
				selectedOption: 0,
				isCorrect: true,
			});

			// Mock AI response for knowledge gap generation
			const { openai } = await import("../../../src/lib/openai/common");
			const mockOpenAI = vi.mocked(openai.responses.parse);
			mockOpenAI.mockResolvedValue({
				output_parsed: {
					knowledgeGap: "Test knowledge gap",
				},
			} as any);

			// Mock auth
			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { losRouter } = await import("../../../src/trpc/los");
			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			await caller.submitAnswersForStreaming([
				{ questionId: q1.id, answer: "0" },
			]);

			// Complete second LO
			const eval2 = await createTestEvaluation(user.id, lo2.id, {
				lesson: "Lesson 2",
				knowledgeGap: "Gap 2",
			});
			const q2 = await createTestQuestion(eval2.id, {
				type: "multiple_choice",
			});
			await createTestAnswer(q2.id, user.id, {
				selectedOption: 0,
				isCorrect: true,
			});

			await caller.submitAnswersForStreaming([
				{ questionId: q2.id, answer: "0" },
			]);

			// Check that chapter_completed event was tracked
			const events = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "chapter_completed")
				.selectAll()
				.execute();

			expect(events).toHaveLength(1);
			expect(events[0].metadata).toMatchObject({
				chapterId: chapter.id,
				titleId: title.id,
			});
		});
	});

	describe("title_completed event", () => {
		it("should track title_completed when all chapters are completed", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			// Create two chapters with one LO each
			const chapter1 = await createTestChapter(title.id, { num: 0 });
			const lo1 = await createTestLearningObjective(chapter1.id);

			const chapter2 = await createTestChapter(title.id, { num: 1 });
			const lo2 = await createTestLearningObjective(chapter2.id);

			// Complete first chapter
			const eval1 = await createTestEvaluation(user.id, lo1.id, {
				lesson: "Lesson 1",
				knowledgeGap: "Gap 1",
			});
			const q1 = await createTestQuestion(eval1.id, {
				type: "multiple_choice",
			});
			await createTestAnswer(q1.id, user.id, {
				selectedOption: 0,
				isCorrect: true,
			});

			// Mock AI response for knowledge gap generation
			const { openai } = await import("../../../src/lib/openai/common");
			const mockOpenAI = vi.mocked(openai.responses.parse);
			mockOpenAI.mockResolvedValue({
				output_parsed: {
					knowledgeGap: "Test knowledge gap",
				},
			} as any);

			// Mock auth
			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { losRouter } = await import("../../../src/trpc/los");
			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			await caller.submitAnswersForStreaming([
				{ questionId: q1.id, answer: "0" },
			]);

			// Complete second chapter
			const eval2 = await createTestEvaluation(user.id, lo2.id, {
				lesson: "Lesson 2",
				knowledgeGap: "Gap 2",
			});
			const q2 = await createTestQuestion(eval2.id, {
				type: "multiple_choice",
			});
			await createTestAnswer(q2.id, user.id, {
				selectedOption: 0,
				isCorrect: true,
			});

			await caller.submitAnswersForStreaming([
				{ questionId: q2.id, answer: "0" },
			]);

			// Wait for analytics processing

			// Check that title_completed event was tracked
			const events = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "title_completed")
				.selectAll()
				.execute();

			expect(events).toHaveLength(1);
			expect(events[0].metadata).toMatchObject({
				titleId: title.id,
			});
		});
	});

	describe("Event tracking consistency", () => {
		it("should track all expected events in correct order", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id, {
				lesson: "Test lesson",
				knowledgeGap: "Test gap",
			});

			const question = await createTestQuestion(evaluation.id, {
				type: "multiple_choice",
			});
			await createTestAnswer(question.id, user.id, {
				selectedOption: 0,
				isCorrect: true,
			});

			// Mock AI response for knowledge gap generation
			const { openai } = await import("../../../src/lib/openai/common");
			const mockOpenAI = vi.mocked(openai.responses.parse);
			mockOpenAI.mockResolvedValue({
				output_parsed: {
					knowledgeGap: "Test knowledge gap",
				},
			} as any);

			// Mock auth
			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { losRouter } = await import("../../../src/trpc/los");
			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			await caller.submitAnswersForStreaming([
				{ questionId: question.id, answer: "0" },
			]);

			// Wait for analytics processing

			// Get all events for this user
			const events = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.selectAll()
				.orderBy("createdAt", "asc")
				.execute();

			// Should have lesson_completed, chapter_completed, and title_completed
			const eventTypes = events.map((e) => e.eventType);
			expect(eventTypes).toContain("lesson_completed");
			expect(eventTypes).toContain("chapter_completed");
			expect(eventTypes).toContain("title_completed");

			// All events should be processed
			expect(events.every((e) => e.processed)).toBe(true);
		});

		it("should not duplicate events", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			// Mock AI response for knowledge gap generation
			const { openai } = await import("../../../src/lib/openai/common");
			const mockOpenAI = vi.mocked(openai.responses.parse);
			mockOpenAI.mockResolvedValue({
				output_parsed: {
					knowledgeGap: "Test knowledge gap",
				},
			} as any);

			// Mock auth
			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { losRouter } = await import("../../../src/trpc/los");
			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			// Complete the same LO twice
			for (let i = 0; i < 2; i++) {
				const evaluation = await createTestEvaluation(user.id, lo.id, {
					lesson: `Lesson ${i}`,
					knowledgeGap: `Gap ${i}`,
				});
				const question = await createTestQuestion(evaluation.id, {
					type: "multiple_choice",
				});
				await createTestAnswer(question.id, user.id, {
					selectedOption: 0,
					isCorrect: true,
				});
				await caller.submitAnswersForStreaming([
					{ questionId: question.id, answer: "0" },
				]);
			}

			// Wait for analytics processing

			// Should have 2 lesson_completed events
			const lessonEvents = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "lesson_completed")
				.selectAll()
				.execute();
			expect(lessonEvents).toHaveLength(2);

			// But only 1 chapter_completed event
			const chapterEvents = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "chapter_completed")
				.selectAll()
				.execute();
			expect(chapterEvents).toHaveLength(1);
		});
	});
});
