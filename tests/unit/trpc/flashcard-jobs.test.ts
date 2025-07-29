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

const mockSession = (session, user) => ({
	session: {
		id: session.id,
		userId: user.id,
		expiresAt: session.expires_at,
		token: session.token,
		createdAt: session.created_at,
		updatedAt: session.updated_at,
		ipAddress: session.ip_address,
		userAgent: session.user_agent,
	},
	user: {
		id: user.id,
		name: user.name,
		email: user.email,
		stripe_customer_id: user.stripeCustomerId,
		role: user.role,
		emailVerified: user.emailVerified,
		image: user.image,
		createdAt: user.createdAt,
		updatedAt: user.updatedAt,
		isAnonymous: user.isAnonymous,
	},
});

describe("Flashcard Job Generation", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("answerQuestions mutation", () => {
		it("should queue flashcard generation job when all learning objectives are completed", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const lo1 = await createTestLearningObjective(chapter.id, { num: 1 });
			const eval1 = await createTestEvaluation(user.id, lo1.id, {
				score: 95,
				gradedAt: new Date(),
			});
			const lo2 = await createTestLearningObjective(chapter.id, { num: 2 });
			await createTestEvaluation(user.id, lo2.id, {
				score: 92,
				gradedAt: new Date(),
			});

			const question = await createTestQuestion(eval1.id);
			const caller = losRouter.createCaller({});
			await caller.answerQuestions([
				{
					questionId: question.id,
					answer: question.correctOption?.toString() ?? "0",
				},
			]);

			const { getBoss } = await import("../../../src/workers/pgBoss");
			const mockGetBoss = vi.mocked(getBoss);
			expect(mockGetBoss).toHaveBeenCalled();
			const mockBoss = await mockGetBoss.mock.results[0].value;
			expect(mockBoss.send).toHaveBeenCalledTimes(2);
			expect(mockBoss.send).toHaveBeenCalledWith({
				name: "llm-queue",
				data: {
					query: "flashcards",
					chapterId: chapter.id,
					titleId: title.id,
					userId: user.id,
					timestamp: expect.any(Number),
				},
			});
		});

		it("should not queue flashcard generation job when not all learning objectives are completed", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const lo1 = await createTestLearningObjective(chapter.id, { num: 1 });
			await createTestEvaluation(user.id, lo1.id, { score: 95 });

			// incomplete lo
			await createTestLearningObjective(chapter.id, { num: 2 });

			const currentEval = await createTestEvaluation(user.id, lo1.id, {
				score: null,
				lesson: "Test lesson",
			});
			const question = await createTestQuestion(currentEval.id);

			const caller = losRouter.createCaller({});
			await caller.answerQuestions([
				{
					questionId: question.id,
					answer: question.correctOption?.toString() ?? "0",
				},
			]);
			const { getBoss } = await import("../../../src/workers/pgBoss");
			const mockGetBoss = vi.mocked(getBoss);
			const mockBoss = await mockGetBoss.mock.results[0].value;
			expect(mockBoss.send).not.toHaveBeenCalledWith(
				expect.objectContaining({
					data: expect.objectContaining({
						query: "flashcards",
					}),
				}),
			);
		});

		it("should queue flashcard generation job when flashcards already exist", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const lo1 = await createTestLearningObjective(chapter.id, { num: 1 });
			await createTestEvaluation(user.id, lo1.id, {
				score: 95,
				gradedAt: new Date(),
			});
			const lo2 = await createTestLearningObjective(chapter.id, { num: 2 });
			await createTestEvaluation(user.id, lo2.id, {
				score: 92,
				gradedAt: new Date(),
			});

			await testDb
				.insertInto("flashcards")
				.values({
					chapterId: chapter.id,
					userId: user.id,
					front: "Existing flashcard",
					back: "Existing answer",
				})
				.execute();
			const currentEval = await testDb
				.insertInto("evaluations")
				.values({
					userId: user.id,
					loId: lo1.id,
					lesson: "Test lesson",
				})
				.returningAll()
				.executeTakeFirstOrThrow();
			const question = await createTestQuestion(currentEval.id);

			const caller = losRouter.createCaller({});
			await caller.answerQuestions([
				{
					questionId: question.id,
					answer: question.correctOption?.toString() ?? "0",
				},
			]);

			const { getBoss } = await import("../../../src/workers/pgBoss");
			const mockGetBoss = vi.mocked(getBoss);
			expect(mockGetBoss).toHaveBeenCalled();
			const mockBoss = await mockGetBoss.mock.results[0].value;
			expect(mockBoss.send).toHaveBeenCalledWith(
				expect.objectContaining({
					data: expect.objectContaining({
						query: "flashcards",
					}),
				}),
			);
		});

		it("should not queue flashcard generation job when learning objective scores are below 90", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const lo1 = await createTestLearningObjective(chapter.id, { num: 1 });
			await createTestEvaluation(user.id, lo1.id, {
				score: 85,
				gradedAt: new Date(),
			});
			const lo2 = await createTestLearningObjective(chapter.id, { num: 2 });
			await createTestEvaluation(user.id, lo2.id, {
				score: 88,
				gradedAt: new Date(),
			});

			const currentEval = await createTestEvaluation(user.id, lo1.id, {
				lesson: "Test lesson",
			});
			const question = await createTestQuestion(currentEval.id);

			const caller = losRouter.createCaller({});
			await caller.answerQuestions([
				{
					questionId: question.id,
					answer: question.correctOption?.toString() ?? "0",
				},
			]);

			const { getBoss } = await import("../../../src/workers/pgBoss");
			const mockGetBoss = vi.mocked(getBoss);
			expect(mockGetBoss).toHaveBeenCalled();
			const mockBoss = await mockGetBoss.mock.results[0].value;
			expect(mockBoss.send).not.toHaveBeenCalledWith(
				expect.objectContaining({
					data: expect.objectContaining({
						query: "flashcards",
					}),
				}),
			);
		});
	});
});
