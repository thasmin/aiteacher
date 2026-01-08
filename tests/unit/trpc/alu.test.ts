import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createTestAlu,
	createTestAluAnswer,
	createTestAluFlashcard,
	createTestAluLO,
	createTestAluQuestion,
	createTestAluSession,
	createTestKnowledgeGapScore,
	createTestQuestionLoWeight,
	createTestSession,
	createTestTitle,
	createTestUser,
	createTestZone,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { testDb } from "../../db/test-db";
import { mockSession } from "./utils";

// Mock pgBoss
vi.mock("../../../src/workers/pgBoss", () => ({
	getBoss: vi.fn().mockResolvedValue({
		send: vi.fn().mockResolvedValue(undefined),
	}),
}));

// Mock Redis
vi.mock("../../../src/lib/redis", () => ({
	subscribeAluFeedbackUpdates: vi.fn(),
	publishAluFeedbackUpdate: vi.fn(),
}));

// Mock Bugsnag
vi.mock("../../../postgres/utils", () => ({
	startBugsnag: vi.fn(),
	notifyBugsnag: vi.fn(),
	logError: vi.fn(),
	log: vi.fn(),
}));

// Check if ALU tables exist before running tests
async function checkAluTablesExist(): Promise<boolean> {
	try {
		await testDb.selectFrom("alus").select("id").limit(1).execute();
		return true;
	} catch {
		return false;
	}
}

const aluTablesExistPromise = checkAluTablesExist();

describe("ALU Router", () => {
	let mockBossSend: any;

	beforeAll(async () => {
		const aluTablesExist = await aluTablesExistPromise;
		if (aluTablesExist) {
			await setupTestDatabase();
		}
		const pgBossModule = await import("../../../src/workers/pgBoss");
		const mockGetBoss = vi.mocked(pgBossModule.getBoss);
		mockBossSend = vi.fn().mockResolvedValue(undefined);
		mockGetBoss.mockResolvedValue({ send: mockBossSend } as any);
	});

	beforeEach(async ({ skip }) => {
		const aluTablesExist = await aluTablesExistPromise;
		if (!aluTablesExist) {
			skip();
			return;
		}
		vi.clearAllMocks();
	});

	describe("getQuiz", () => {
		it("should return ALU data with scenario and questions", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id, {
				scenario: "Test scenario content",
			});
			const question = await createTestAluQuestion(alu.id, {
				num: 1,
				text: "Test question?",
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.getQuiz({
				titleSlug: title.slug,
				zoneSlug: zone.slug,
				aluSlug: alu.slug,
			});

			expect(result.alu.name).toBe(alu.name);
			expect(result.alu.scenario).toBe("Test scenario content");
			expect(result.questions.alu).toHaveLength(1);
			expect(result.questions.alu[0].text).toBe("Test question?");
		});

		it("should create session if none exists", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.getQuiz({
				titleSlug: title.slug,
				zoneSlug: zone.slug,
				aluSlug: alu.slug,
			});

			expect(result.session.id).toBeDefined();

			// Verify session was created in DB
			const aluSession = await testDb
				.selectFrom("aluSessions")
				.selectAll()
				.where("aluId", "=", alu.id)
				.where("userId", "=", user.id)
				.executeTakeFirst();

			expect(aluSession).toBeDefined();
		});

		it("should return existing session if one exists", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const existingSession = await createTestAluSession(alu.id, user.id, {
				lessonViewedAt: new Date(),
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.getQuiz({
				titleSlug: title.slug,
				zoneSlug: zone.slug,
				aluSlug: alu.slug,
			});

			expect(result.session.id).toBe(existingSession.id);
			expect(result.session.lessonViewed).toBe(true);
		});

		it("should return questions ordered by num", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);

			// Create questions out of order
			await createTestAluQuestion(alu.id, { num: 3, text: "Question 3" });
			await createTestAluQuestion(alu.id, { num: 1, text: "Question 1" });
			await createTestAluQuestion(alu.id, { num: 2, text: "Question 2" });

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.getQuiz({
				titleSlug: title.slug,
				zoneSlug: zone.slug,
				aluSlug: alu.slug,
			});

			expect(result.questions.alu).toHaveLength(3);
			expect(result.questions.alu[0].text).toBe("Question 1");
			expect(result.questions.alu[1].text).toBe("Question 2");
			expect(result.questions.alu[2].text).toBe("Question 3");
		});

		it("should throw NOT_FOUND for invalid slugs", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			await expect(
				caller.getQuiz({
					titleSlug: "non-existent",
					zoneSlug: "non-existent",
					aluSlug: "non-existent",
				}),
			).rejects.toThrow("ALU not found");
		});

		it("should return learning objectives with KGS scores", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const lo = await createTestAluLO(alu.id, { name: "Test LO" });
			await createTestKnowledgeGapScore(user.id, lo.id, {
				score: 0.25,
				answerCount: 3,
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.getQuiz({
				titleSlug: title.slug,
				zoneSlug: zone.slug,
				aluSlug: alu.slug,
			});

			expect(result.learningObjectives).toHaveLength(1);
			expect(result.learningObjectives[0].name).toBe("Test LO");
			expect(result.learningObjectives[0].kgs).toEqual({
				score: 0.25,
				answerCount: 3,
			});
		});

		it("should return existing answers for session", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const question = await createTestAluQuestion(alu.id, { num: 1 });
			const aluSession = await createTestAluSession(alu.id, user.id);
			await createTestAluAnswer(aluSession.id, question.id, {
				selectedOption: 2,
				isCorrect: true,
				confidence: 4,
				feedback: "Great job!",
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.getQuiz({
				titleSlug: title.slug,
				zoneSlug: zone.slug,
				aluSlug: alu.slug,
			});

			expect(result.existingAnswers).toHaveLength(1);
			expect(result.existingAnswers[0]).toMatchObject({
				questionId: question.id,
				selectedOption: 2,
				isCorrect: true,
				confidence: 4,
				feedback: "Great job!",
			});
		});
	});

	describe("markLessonViewed", () => {
		it("should set lessonViewedAt on session", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const aluSession = await createTestAluSession(alu.id, user.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.markLessonViewed({
				sessionId: aluSession.id,
			});

			expect(result.updated).toBe(true);

			// Verify in DB
			const updatedSession = await testDb
				.selectFrom("aluSessions")
				.select("lessonViewedAt")
				.where("id", "=", aluSession.id)
				.executeTakeFirst();

			expect(updatedSession?.lessonViewedAt).not.toBeNull();
		});

		it("should return updated false if already viewed", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const aluSession = await createTestAluSession(alu.id, user.id, {
				lessonViewedAt: new Date(),
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.markLessonViewed({
				sessionId: aluSession.id,
			});

			expect(result.updated).toBe(false);
		});

		it("should only update sessions belonging to the user", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user1 = await createTestUser();
			const user2 = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const user2Session = await createTestAluSession(alu.id, user2.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user1);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user1),
			);

			const ctx = { session: { userId: user1.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.markLessonViewed({
				sessionId: user2Session.id,
			});

			expect(result.updated).toBe(false);
		});
	});

	describe("submitAnswer", () => {
		it("should create answer record with correct/incorrect status", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const question = await createTestAluQuestion(alu.id, {
				num: 1,
				correctOption: 2,
			});
			const aluSession = await createTestAluSession(alu.id, user.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.submitAnswer({
				sessionId: aluSession.id,
				questionId: question.id,
				selectedOption: 2,
				confidence: 4,
			});

			expect(result.isCorrect).toBe(true);
			expect(result.answerId).toBeDefined();

			// Verify answer in DB
			const answer = await testDb
				.selectFrom("aluAnswers")
				.selectAll()
				.where("id", "=", result.answerId)
				.executeTakeFirst();

			expect(answer?.selectedOption).toBe(2);
			expect(answer?.isCorrect).toBe(true);
			expect(answer?.confidence).toBe(4);
		});

		it("should identify incorrect answers", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const question = await createTestAluQuestion(alu.id, {
				num: 1,
				correctOption: 2,
			});
			const aluSession = await createTestAluSession(alu.id, user.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.submitAnswer({
				sessionId: aluSession.id,
				questionId: question.id,
				selectedOption: 1, // Wrong answer
				confidence: 3,
			});

			expect(result.isCorrect).toBe(false);
		});

		it("should calculate and store KGS for affected LOs", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const lo = await createTestAluLO(alu.id, { num: 1 });
			const question = await createTestAluQuestion(alu.id, {
				num: 1,
				correctOption: 0,
			});
			await createTestQuestionLoWeight(question.id, lo.id, 1.0);
			const aluSession = await createTestAluSession(alu.id, user.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.submitAnswer({
				sessionId: aluSession.id,
				questionId: question.id,
				selectedOption: 0, // Correct
				confidence: 5, // High confidence
			});

			// Verify KGS was created
			expect(result.kgsUpdates).toHaveLength(1);
			expect(result.kgsUpdates[0].loId).toBe(lo.id);
			expect(result.kgsUpdates[0].newKGS).toBe(0); // High confidence correct = 0 KGS

			// Verify in DB
			const kgs = await testDb
				.selectFrom("knowledgeGapScores")
				.selectAll()
				.where("userId", "=", user.id)
				.where("loId", "=", lo.id)
				.executeTakeFirst();

			expect(kgs).toBeDefined();
			expect(Number(kgs?.score)).toBe(0);
		});

		it("should update existing KGS using exponential moving average", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const lo = await createTestAluLO(alu.id, { num: 1 });
			const question = await createTestAluQuestion(alu.id, {
				num: 1,
				correctOption: 0,
			});
			await createTestQuestionLoWeight(question.id, lo.id, 1.0);
			const aluSession = await createTestAluSession(alu.id, user.id);
			// Create existing KGS
			await createTestKnowledgeGapScore(user.id, lo.id, {
				score: 0.5,
				answerCount: 2,
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.submitAnswer({
				sessionId: aluSession.id,
				questionId: question.id,
				selectedOption: 0, // Correct
				confidence: 5, // High confidence
			});

			// EMA: newKGS = 0.4 * 0 + 0.6 * 0.5 = 0.3
			expect(result.kgsUpdates[0].newKGS).toBeCloseTo(0.3);
			expect(result.kgsUpdates[0].previousKGS).toBe(0.5);
		});

		it("should create KGS audit log entries", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const lo = await createTestAluLO(alu.id, { num: 1 });
			const question = await createTestAluQuestion(alu.id, {
				num: 1,
				correctOption: 0,
			});
			await createTestQuestionLoWeight(question.id, lo.id, 0.8);
			const aluSession = await createTestAluSession(alu.id, user.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.submitAnswer({
				sessionId: aluSession.id,
				questionId: question.id,
				selectedOption: 0,
				confidence: 4,
			});

			// Verify audit log
			const auditLog = await testDb
				.selectFrom("kgsAuditLog")
				.selectAll()
				.where("userId", "=", user.id)
				.where("loId", "=", lo.id)
				.where("answerId", "=", result.answerId)
				.executeTakeFirst();

			expect(auditLog).toBeDefined();
			expect(auditLog?.isCorrect).toBe(true);
			expect(auditLog?.confidence).toBe(4);
			expect(Number(auditLog?.questionWeight)).toBeCloseTo(0.8);
		});

		it("should use lessonViewed status in KGS calculation", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const lo = await createTestAluLO(alu.id, { num: 1 });
			const question = await createTestAluQuestion(alu.id, {
				num: 1,
				correctOption: 0,
			});
			await createTestQuestionLoWeight(question.id, lo.id, 1.0);
			// Session with lesson viewed
			const aluSession = await createTestAluSession(alu.id, user.id, {
				lessonViewedAt: new Date(),
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.submitAnswer({
				sessionId: aluSession.id,
				questionId: question.id,
				selectedOption: 0, // Correct
				confidence: 5, // High confidence
			});

			// With lesson viewed, high confidence correct = 0.2 (recognition, not recall)
			expect(result.kgsUpdates[0].newKGS).toBeCloseTo(0.2);
		});

		it("should queue feedback generation job", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const question = await createTestAluQuestion(alu.id, { num: 1 });
			const aluSession = await createTestAluSession(alu.id, user.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			await caller.submitAnswer({
				sessionId: aluSession.id,
				questionId: question.id,
				selectedOption: 0,
				confidence: 3,
			});

			expect(mockBossSend).toHaveBeenCalledWith(
				expect.objectContaining({
					name: "llm-queue",
					data: expect.objectContaining({
						query: "aluFeedback",
					}),
				}),
			);
		});

		it("should increment answerCount on KGS update", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const lo = await createTestAluLO(alu.id, { num: 1 });
			const question = await createTestAluQuestion(alu.id, {
				num: 1,
				correctOption: 0,
			});
			await createTestQuestionLoWeight(question.id, lo.id, 1.0);
			const aluSession = await createTestAluSession(alu.id, user.id);
			// Create existing KGS with answerCount = 2
			await createTestKnowledgeGapScore(user.id, lo.id, {
				score: 0.5,
				answerCount: 2,
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			await caller.submitAnswer({
				sessionId: aluSession.id,
				questionId: question.id,
				selectedOption: 0,
				confidence: 5,
			});

			// Verify answerCount was incremented
			const kgs = await testDb
				.selectFrom("knowledgeGapScores")
				.select("answerCount")
				.where("userId", "=", user.id)
				.where("loId", "=", lo.id)
				.executeTakeFirst();

			expect(kgs?.answerCount).toBe(3);
		});
	});

	describe("completeSession", () => {
		it("should set completedAt on session", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const aluSession = await createTestAluSession(alu.id, user.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.completeSession({
				sessionId: aluSession.id,
			});

			expect(result.completed).toBe(true);

			// Verify in DB
			const updatedSession = await testDb
				.selectFrom("aluSessions")
				.select("completedAt")
				.where("id", "=", aluSession.id)
				.executeTakeFirst();

			expect(updatedSession?.completedAt).not.toBeNull();
		});

		it("should return completed false if already complete", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const aluSession = await createTestAluSession(alu.id, user.id, {
				completedAt: new Date(),
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.completeSession({
				sessionId: aluSession.id,
			});

			expect(result.completed).toBe(false);
		});

		it("should queue flashcard generation job", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const aluSession = await createTestAluSession(alu.id, user.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			await caller.completeSession({
				sessionId: aluSession.id,
			});

			expect(mockBossSend).toHaveBeenCalledWith(
				expect.objectContaining({
					name: "llm-queue",
					data: expect.objectContaining({
						query: "aluFlashcards",
						aluId: alu.id,
						userId: user.id,
					}),
				}),
			);
		});

		it("should not complete other users sessions", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user1 = await createTestUser();
			const user2 = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const user2Session = await createTestAluSession(alu.id, user2.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user1);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user1),
			);

			const ctx = { session: { userId: user1.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.completeSession({
				sessionId: user2Session.id,
			});

			expect(result.completed).toBe(false);

			// Verify session was not updated
			const unchangedSession = await testDb
				.selectFrom("aluSessions")
				.select("completedAt")
				.where("id", "=", user2Session.id)
				.executeTakeFirst();

			expect(unchangedSession?.completedAt).toBeNull();
		});
	});

	describe("getFlashcards", () => {
		it("should return flashcards for completed ALU", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			await createTestAluSession(alu.id, user.id, {
				completedAt: new Date(),
			});
			const flashcard = await createTestAluFlashcard(alu.id, user.id, {
				front: "Test front",
				back: "Test back",
				justification: "Test justification",
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.getFlashcards({
				titleSlug: title.slug,
				zoneSlug: zone.slug,
				aluSlug: alu.slug,
			});

			expect(result.isComplete).toBe(true);
			expect(result.flashcards).toHaveLength(1);
			expect(result.flashcards[0]).toMatchObject({
				id: flashcard.id,
				front: "Test front",
				back: "Test back",
				justification: "Test justification",
			});
		});

		it("should return empty array if ALU not completed", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			// No completed session

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.getFlashcards({
				titleSlug: title.slug,
				zoneSlug: zone.slug,
				aluSlug: alu.slug,
			});

			expect(result.isComplete).toBe(false);
			expect(result.flashcards).toHaveLength(0);
		});

		it("should throw NOT_FOUND for invalid slugs", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			await expect(
				caller.getFlashcards({
					titleSlug: "non-existent",
					zoneSlug: "non-existent",
					aluSlug: "non-existent",
				}),
			).rejects.toThrow("ALU not found");
		});
	});

	describe("getKGSHistory", () => {
		it("should return audit log entries for an LO", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const lo = await createTestAluLO(alu.id, {
				name: "Test LO",
				description: "Test description",
			});
			const question = await createTestAluQuestion(alu.id, {
				num: 1,
				correctOption: 0,
			});
			await createTestQuestionLoWeight(question.id, lo.id, 1.0);
			const aluSession = await createTestAluSession(alu.id, user.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			// Submit an answer to create audit log
			await caller.submitAnswer({
				sessionId: aluSession.id,
				questionId: question.id,
				selectedOption: 0,
				confidence: 4,
			});

			const result = await caller.getKGSHistory({ loId: lo.id });

			expect(result.learningObjective?.name).toBe("Test LO");
			expect(result.currentScore).toBeDefined();
			expect(result.history).toHaveLength(1);
			expect(result.history[0].isCorrect).toBe(true);
			expect(result.history[0].confidence).toBe(4);
		});

		it("should return null for LO with no scores", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const lo = await createTestAluLO(alu.id, { name: "Unused LO" });

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.getKGSHistory({ loId: lo.id });

			expect(result.learningObjective?.name).toBe("Unused LO");
			expect(result.currentScore).toBeNull();
			expect(result.history).toHaveLength(0);
		});
	});
});
