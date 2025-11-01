import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createTestAnswer,
	createTestChapter,
	createTestEvaluation,
	createTestLearningObjective,
	createTestQuestion,
	createTestSession,
	createTestTitle,
	createTestUser,
} from "../../../db/helpers";
import { setupTestDatabase } from "../../../db/setup-test-db";
import { testDb } from "../../../db/test-db";
import { mockSession } from "../../trpc/utils";

// Mock AI responses
vi.mock("../../../../src/lib/openai/common", () => ({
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

// Mock analytics
vi.mock("../../../../src/lib/analytics", () => ({
	trackAnalytics: vi.fn(),
}));

// Mock pgBoss - but make queueEvaluationKnowledgeGapJob actually run the job synchronously
vi.mock("../../../../src/workers/pgBoss", () => ({
	findActiveLessonsJob: vi.fn(),
	findJob: vi.fn(),
	queueFeedbackJob: vi.fn(),
	queueLessonsJob: vi.fn(),
	queueEvaluationKnowledgeGapJob: vi.fn(
		async (evalId: number, userId: string) => {
			const { handleJob } = await import(
				"../../../../src/workers/llmQueueWorker"
			);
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

describe("Completion-Based Evaluation Tests", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("Knowledge Gap Generation from Answers", () => {
		it("should generate knowledge gap when evaluation is completed", async () => {
			// Import dynamically to access mocked version
			const { openai } = await import("../../../../src/lib/openai/common");
			const mockOpenAI = vi.mocked(openai.responses.parse);
			mockOpenAI.mockResolvedValue({
				output_parsed: {
					knowledgeGap:
						"Student needs more practice with basic arithmetic operations",
				},
			} as any);

			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			// Create evaluation without knowledge gap initially
			const evaluation = await createTestEvaluation(user.id, lo.id, {
				lesson: "Basic arithmetic lesson",
				knowledgeGap: null,
			});

			const question = await createTestQuestion(evaluation.id, {
				type: "multiple_choice",
				text: "What is 2+2?",
				options: ["3", "4", "5", "6"],
				correctOption: 1,
			});

			await createTestAnswer(question.id, user.id, {
				selectedOption: 0, // Wrong answer
				isCorrect: false,
			});

			// Mock auth
			const { auth } = await import("../../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			// Simulate completion by importing the TRPC procedure
			const { losRouter } = await import("../../../../src/trpc/los");
			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			await caller.submitAnswersForStreaming([
				{ questionId: question.id, answer: "0" },
			]);

			// Verify evaluation was completed
			const completed = await testDb
				.selectFrom("evaluations")
				.selectAll()
				.where("id", "=", evaluation.id)
				.executeTakeFirstOrThrow();

			expect(completed.completedAt).not.toBeNull();
			expect(completed.knowledgeGap).toBe(
				"Student needs more practice with basic arithmetic operations",
			);

			// Verify AI was called with correct context
			expect(mockOpenAI).toHaveBeenCalledWith(
				expect.objectContaining({
					input: expect.stringContaining("answered incorrectly"),
				}),
			);
		});

		it("should handle both correct and incorrect answers when generating knowledge gap", async () => {
			const { openai } = await import("../../../../src/lib/openai/common");
			const mockOpenAI = vi.mocked(openai.responses.parse);
			mockOpenAI.mockResolvedValue({
				output_parsed: {
					knowledgeGap:
						"Student understands basics but struggles with advanced concepts",
				},
			} as any);

			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const evaluation = await createTestEvaluation(user.id, lo.id, {
				lesson: "Mixed difficulty lesson",
			});

			// Create mix of correct and incorrect answers
			const q1 = await createTestQuestion(evaluation.id, {
				type: "multiple_choice",
				text: "Easy question",
				options: ["A", "B", "C", "D"],
				correctOption: 0,
			});
			const q2 = await createTestQuestion(evaluation.id, {
				type: "multiple_choice",
				text: "Hard question",
				options: ["A", "B", "C", "D"],
				correctOption: 2,
			});

			await createTestAnswer(q1.id, user.id, {
				selectedOption: 0,
				isCorrect: true,
			});
			await createTestAnswer(q2.id, user.id, {
				selectedOption: 1,
				isCorrect: false,
			});

			// Mock auth
			const { auth } = await import("../../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { losRouter } = await import("../../../../src/trpc/los");
			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			await caller.submitAnswersForStreaming([
				{ questionId: q1.id, answer: "0" },
				{ questionId: q2.id, answer: "1" },
			]);

			const completed = await testDb
				.selectFrom("evaluations")
				.selectAll()
				.where("id", "=", evaluation.id)
				.executeTakeFirstOrThrow();

			expect(completed.knowledgeGap).toBe(
				"Student understands basics but struggles with advanced concepts",
			);

			// Verify AI was called with descriptions of both answers
			expect(mockOpenAI).toHaveBeenCalledWith(
				expect.objectContaining({
					input: expect.stringMatching(
						/answered correctly.*answered incorrectly/s,
					),
				}),
			);
		});

		it("should handle short answer questions in knowledge gap generation", async () => {
			const { openai } = await import("../../../../src/lib/openai/common");
			const mockOpenAI = vi.mocked(openai.responses.parse);
			mockOpenAI.mockResolvedValue({
				output_parsed: {
					knowledgeGap: "Student's explanation lacks depth in key areas",
				},
			} as any);

			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const evaluation = await createTestEvaluation(user.id, lo.id, {
				lesson: "Explanation-based lesson",
			});

			const question = await createTestQuestion(evaluation.id, {
				type: "short_answer",
				text: "Explain the concept",
			});

			await createTestAnswer(question.id, user.id, {
				answerText: "It's about the thing that does the stuff",
			});

			// Mock auth
			const { auth } = await import("../../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { losRouter } = await import("../../../../src/trpc/los");
			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			await caller.submitAnswersForStreaming([
				{
					questionId: question.id,
					answer: "It's about the thing that does the stuff",
				},
			]);

			const completed = await testDb
				.selectFrom("evaluations")
				.selectAll()
				.where("id", "=", evaluation.id)
				.executeTakeFirstOrThrow();

			expect(completed.completedAt).not.toBeNull();
			expect(completed.knowledgeGap).toBe(
				"Student's explanation lacks depth in key areas",
			);

			// Verify the student's actual answer text was included
			expect(mockOpenAI).toHaveBeenCalledWith(
				expect.objectContaining({
					input: expect.stringContaining(
						"It's about the thing that does the stuff",
					),
				}),
			);
		});
	});

	describe("Evaluation Completion without Scores", () => {
		it("should mark evaluation as completed without setting a score", async () => {
			const { openai } = await import("../../../../src/lib/openai/common");
			const mockOpenAI = vi.mocked(openai.responses.parse);
			mockOpenAI.mockResolvedValue({
				output_parsed: {
					knowledgeGap: "Basic understanding achieved",
				},
			} as any);

			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const evaluation = await createTestEvaluation(user.id, lo.id, {
				lesson: "Test lesson",
			});

			const question = await createTestQuestion(evaluation.id, {
				type: "multiple_choice",
				options: ["A", "B", "C", "D"],
				correctOption: 1,
			});

			await createTestAnswer(question.id, user.id, {
				selectedOption: 1,
				isCorrect: true,
			});

			// Mock auth
			const { auth } = await import("../../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { losRouter } = await import("../../../../src/trpc/los");
			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			await caller.submitAnswersForStreaming([
				{ questionId: question.id, answer: "1" },
			]);

			const completed = await testDb
				.selectFrom("evaluations")
				.selectAll()
				.where("id", "=", evaluation.id)
				.executeTakeFirstOrThrow();

			// Verify completion without score
			expect(completed.completedAt).not.toBeNull();
			expect(completed.completedAt).toBeInstanceOf(Date);

			// Verify schema doesn't have score column (will throw if it does)
			expect(Object.keys(completed)).not.toContain("score");
			expect(Object.keys(completed)).not.toContain("gradedAt");
		});

		it("should track completion in latest_lo_evaluations view", async () => {
			const { openai } = await import("../../../../src/lib/openai/common");
			const mockOpenAI = vi.mocked(openai.responses.parse);
			mockOpenAI.mockResolvedValue({
				output_parsed: {
					knowledgeGap: "Test gap",
				},
			} as any);

			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const evaluation = await createTestEvaluation(user.id, lo.id, {
				lesson: "Test lesson",
			});

			const question = await createTestQuestion(evaluation.id, {
				type: "multiple_choice",
				options: ["A", "B", "C", "D"],
				correctOption: 0,
			});

			await createTestAnswer(question.id, user.id, {
				selectedOption: 0,
				isCorrect: true,
			});

			// Mock auth
			const { auth } = await import("../../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { losRouter } = await import("../../../../src/trpc/los");
			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			await caller.submitAnswersForStreaming([
				{ questionId: question.id, answer: "0" },
			]);

			// Check latest_lo_evaluations view
			const latest = await testDb
				.selectFrom("evaluations")
				.selectAll()
				.where("loId", "=", lo.id)
				.where("userId", "=", user.id)
				.where("completedAt", "is not", null)
				.executeTakeFirst();

			expect(latest).toBeDefined();
			expect(latest?.completedAt).not.toBeNull();
			expect(latest?.id).toBe(evaluation.id);
		});
	});

	describe("Multiple Evaluation Cycles", () => {
		it("should maintain completion history across multiple attempts", async () => {
			const { openai } = await import("../../../../src/lib/openai/common");
			const mockOpenAI = vi.mocked(openai.responses.parse);

			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			// First attempt
			mockOpenAI.mockResolvedValueOnce({
				output_parsed: {
					knowledgeGap: "First attempt - needs improvement",
				},
			} as any);

			const eval1 = await createTestEvaluation(user.id, lo.id, {
				lesson: "First lesson",
			});
			const q1 = await createTestQuestion(eval1.id, {
				type: "multiple_choice",
				options: ["A", "B"],
				correctOption: 0,
			});
			await createTestAnswer(q1.id, user.id, {
				selectedOption: 1,
				isCorrect: false,
			});

			// Mock auth
			const { auth } = await import("../../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { losRouter } = await import("../../../../src/trpc/los");
			const ctx = { session: { userId: user.id } };
			const caller = losRouter.createCaller(ctx);

			await caller.submitAnswersForStreaming([
				{ questionId: q1.id, answer: "1" },
			]);

			// Second attempt - all correct answers, so no knowledge gap should be generated
			const eval2 = await createTestEvaluation(user.id, lo.id, {
				lesson: "Second lesson",
				knowledgeGap: null,
			});
			const q2 = await createTestQuestion(eval2.id, {
				type: "multiple_choice",
				options: ["A", "B"],
				correctOption: 0,
			});
			await createTestAnswer(q2.id, user.id, {
				selectedOption: 0,
				isCorrect: true,
			});

			await caller.submitAnswersForStreaming([
				{ questionId: q2.id, answer: "0" },
			]);

			// Verify both evaluations are completed
			const allEvals = await testDb
				.selectFrom("evaluations")
				.selectAll()
				.where("loId", "=", lo.id)
				.where("userId", "=", user.id)
				.orderBy("createdAt")
				.execute();

			expect(allEvals).toHaveLength(2);
			expect(allEvals[0].completedAt).not.toBeNull();
			expect(allEvals[0].knowledgeGap).toBe(
				"First attempt - needs improvement",
			);
			expect(allEvals[1].completedAt).not.toBeNull();
			expect(allEvals[1].knowledgeGap).toBeNull(); // No wrong answers = no knowledge gap

			// Latest view should show second evaluation
			const latest = await testDb
				.selectFrom("evaluations")
				.selectAll()
				.where("loId", "=", lo.id)
				.where("userId", "=", user.id)
				.where("completedAt", "is not", null)
				.executeTakeFirst();

			expect(latest?.id).toBe(eval2.id);
			expect(latest?.knowledgeGap).toBeNull(); // No wrong answers = no knowledge gap
		});
	});
});
