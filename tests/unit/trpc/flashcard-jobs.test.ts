import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { losRouter } from "../../../src/trpc/los";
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

vi.mock("../../../src/workers/pgBoss", () => ({
	getBoss: vi.fn().mockResolvedValue({
		send: vi.fn().mockResolvedValue("job-id"),
	}),
}));

vi.mock("../../../src/lib/openai/createEvaluation", () => ({
	default: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../../../src/lib/openai/getAnswerFeedback", () => ({
	default: vi.fn().mockResolvedValue(undefined),
}));

describe("Answer Submission with Streaming", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("submitAnswersForStreaming mutation", () => {
		it("should queue feedback processing job and return evalId and answerIds", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const lo1 = await createTestLearningObjective(chapter.id, { num: 1 });
			const eval1 = await createTestEvaluation(user.id, lo1.id, {
				lesson: "Test lesson",
			});

			const question = await createTestQuestion(eval1.id);
			const caller = losRouter.createCaller({});
			const result = await caller.submitAnswersForStreaming([
				{
					questionId: question.id,
					answer: question.correctOption?.toString() ?? "0",
				},
			]);

			expect(result).toEqual({
				evalId: eval1.id,
				answerIds: expect.arrayContaining([expect.any(Number)]),
			});

			const { getBoss } = await import("../../../src/workers/pgBoss");
			const mockGetBoss = vi.mocked(getBoss);
			expect(mockGetBoss).toHaveBeenCalled();
			const mockBoss = await mockGetBoss.mock.results[0].value;
			expect(mockBoss.send).toHaveBeenCalledWith({
				name: "llm-queue",
				data: {
					query: "feedback",
					evalId: eval1.id,
					answerIds: expect.arrayContaining([expect.any(Number)]),
					userId: user.id,
					timestamp: expect.any(Number),
				},
			});
		});

		it("should queue lessons job when multiple choice answers are incorrect", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const lo1 = await createTestLearningObjective(chapter.id, { num: 1 });
			const currentEval = await createTestEvaluation(user.id, lo1.id, {
				lesson: "Test lesson",
			});
			const question = await createTestQuestion(currentEval.id, {
				type: "multiple_choice",
				correctOption: 1,
			});

			const caller = losRouter.createCaller({});
			await caller.submitAnswersForStreaming([
				{
					questionId: question.id,
					answer: "0", // incorrect answer (correct is 1)
				},
			]);

			const { getBoss } = await import("../../../src/workers/pgBoss");
			const mockGetBoss = vi.mocked(getBoss);
			const mockBoss = await mockGetBoss.mock.results[0].value;
			expect(mockBoss.send).toHaveBeenCalledWith(
				expect.objectContaining({
					data: expect.objectContaining({
						query: "lessons",
						loId: lo1.id,
						userId: user.id,
						timestamp: expect.any(Number),
					}),
				}),
			);
		});

		it("should not queue lessons job when multiple choice answers are correct", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const lo1 = await createTestLearningObjective(chapter.id, { num: 1 });
			const currentEval = await createTestEvaluation(user.id, lo1.id, {
				lesson: "Test lesson",
			});
			const question = await createTestQuestion(currentEval.id, {
				type: "multiple_choice",
				correctOption: 1,
			});

			const caller = losRouter.createCaller({});
			await caller.submitAnswersForStreaming([
				{
					questionId: question.id,
					answer: "1", // correct answer
				},
			]);

			const { getBoss } = await import("../../../src/workers/pgBoss");
			const mockGetBoss = vi.mocked(getBoss);
			const mockBoss = await mockGetBoss.mock.results[0].value;
			expect(mockBoss.send).not.toHaveBeenCalledWith(
				expect.objectContaining({
					data: expect.objectContaining({
						query: "lessons",
					}),
				}),
			);
		});

		it("should create answer records with isComplete false for multiple choice questions", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const lo1 = await createTestLearningObjective(chapter.id, { num: 1 });
			const currentEval = await createTestEvaluation(user.id, lo1.id, {
				lesson: "Test lesson",
			});
			const question = await createTestQuestion(currentEval.id, {
				type: "multiple_choice",
				correctOption: 1,
			});

			const caller = losRouter.createCaller({});
			const result = await caller.submitAnswersForStreaming([
				{
					questionId: question.id,
					answer: "0", // incorrect answer
				},
			]);

			// Check that answer was created with isComplete: false
			expect(result.answerIds).toHaveLength(1);
			const answerId = result.answerIds[0];
			expect(answerId).toBeDefined();
			if (!answerId) throw new Error("No answerId returned");

			const answer = await testDb
				.selectFrom("answers")
				.selectAll()
				.where("id", "=", answerId)
				.executeTakeFirst();

			expect(answer).toMatchObject({
				questionId: question.id,
				userId: user.id,
				selectedOption: 0,
				isCorrect: false,
				isComplete: false, // Should be false for incorrect multiple choice
			});
		});
	});
});
