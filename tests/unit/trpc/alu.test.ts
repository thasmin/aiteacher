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
			await createTestAluQuestion(alu.id, {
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

	describe("getProgress", () => {
		it("should return zones with ALU completion counts", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone1 = await createTestZone(title.id, { num: 1, name: "Zone 1" });
			const zone2 = await createTestZone(title.id, { num: 2, name: "Zone 2" });
			const alu1 = await createTestAlu(zone1.id, { num: 1 });
			await createTestAlu(zone1.id, { num: 2 });
			await createTestAlu(zone2.id, { num: 1 });

			// Complete one ALU in zone1
			await createTestAluSession(alu1.id, user.id, {
				completedAt: new Date(),
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.getProgress({ titleSlug: title.slug });

			expect(result.title.id).toBe(title.id);
			expect(result.zones).toHaveLength(2);
			expect(result.zones[0].name).toBe("Zone 1");
			expect(result.zones[0].totalAlus).toBe(2);
			expect(result.zones[0].completedAlus).toBe(1);
			expect(result.zones[0].isComplete).toBe(false);
			expect(result.zones[1].name).toBe("Zone 2");
			expect(result.zones[1].totalAlus).toBe(1);
			expect(result.zones[1].completedAlus).toBe(0);
		});

		it("should return mastered LO count (KGS < 0.3)", async () => {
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
			const lo1 = await createTestAluLO(alu.id, { num: 1 });
			const lo2 = await createTestAluLO(alu.id, { num: 2 });
			const lo3 = await createTestAluLO(alu.id, { num: 3 });

			// lo1 and lo2 are mastered (< 0.3), lo3 is not
			await createTestKnowledgeGapScore(user.id, lo1.id, { score: 0.1 });
			await createTestKnowledgeGapScore(user.id, lo2.id, { score: 0.2 });
			await createTestKnowledgeGapScore(user.id, lo3.id, { score: 0.5 });

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.getProgress({ titleSlug: title.slug });

			expect(result.kgsStats.masteredCount).toBe(2);
		});

		it("should return gap LO count (KGS >= 0.7)", async () => {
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
			const lo1 = await createTestAluLO(alu.id, { num: 1 });
			const lo2 = await createTestAluLO(alu.id, { num: 2 });
			const lo3 = await createTestAluLO(alu.id, { num: 3 });

			// lo1 is a gap (>= 0.7), lo2 and lo3 are not
			await createTestKnowledgeGapScore(user.id, lo1.id, { score: 0.8 });
			await createTestKnowledgeGapScore(user.id, lo2.id, { score: 0.5 });
			await createTestKnowledgeGapScore(user.id, lo3.id, { score: 0.2 });

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.getProgress({ titleSlug: title.slug });

			expect(result.kgsStats.gapCount).toBe(1);
		});

		it("should return all LO scores grouped by zone/ALU", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id, { name: "Test Zone" });
			const alu = await createTestAlu(zone.id, { name: "Test ALU" });
			const lo = await createTestAluLO(alu.id, { name: "Test LO" });

			await createTestKnowledgeGapScore(user.id, lo.id, {
				score: 0.35,
				answerCount: 5,
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.getProgress({ titleSlug: title.slug });

			expect(result.loScores).toHaveLength(1);
			expect(result.loScores[0]).toMatchObject({
				loId: lo.id,
				loName: "Test LO",
				aluId: alu.id,
				aluName: "Test ALU",
				zoneId: zone.id,
				zoneName: "Test Zone",
				score: 0.35,
				answerCount: 5,
			});
		});

		it("should throw NOT_FOUND for non-ALU titles", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			// Default contentModel is not 'alu'

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			await expect(
				caller.getProgress({ titleSlug: title.slug }),
			).rejects.toThrow("ALU-based title not found");
		});
	});

	describe("generateFlashcards", () => {
		it.skip("should trigger flashcard generation for completed ALU (requires pgboss schema)", async () => {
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

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.generateFlashcards({
				titleSlug: title.slug,
				zoneSlug: zone.slug,
				aluSlug: alu.slug,
			});

			expect(result.success).toBe(true);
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

		it("should throw PRECONDITION_FAILED if ALU not completed", async () => {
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

			await expect(
				caller.generateFlashcards({
					titleSlug: title.slug,
					zoneSlug: zone.slug,
					aluSlug: alu.slug,
				}),
			).rejects.toThrow("ALU must be completed before generating flashcards");
		});

		it("should return success if flashcards already exist", async () => {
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
			await createTestAluFlashcard(alu.id, user.id, {
				front: "Existing flashcard",
				back: "Answer",
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.generateFlashcards({
				titleSlug: title.slug,
				zoneSlug: zone.slug,
				aluSlug: alu.slug,
			});

			expect(result.success).toBe(true);
			expect(result.message).toBe("Flashcards already exist");
			// Should not queue a new job
			expect(mockBossSend).not.toHaveBeenCalled();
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
				caller.generateFlashcards({
					titleSlug: "non-existent",
					zoneSlug: "non-existent",
					aluSlug: "non-existent",
				}),
			).rejects.toThrow("ALU not found");
		});
	});

	describe("submitAnswer - error handling", () => {
		it("should throw error for non-existent session", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const question = await createTestAluQuestion(alu.id, { num: 1 });

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			await expect(
				caller.submitAnswer({
					sessionId: 99999, // Non-existent session
					questionId: question.id,
					selectedOption: 0,
					confidence: 3,
				}),
			).rejects.toThrow();
		});

		it("should throw error when submitting to another user's session", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user1 = await createTestUser();
			const user2 = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const question = await createTestAluQuestion(alu.id, { num: 1 });
			const user2Session = await createTestAluSession(alu.id, user2.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user1);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user1),
			);

			const ctx = { session: { userId: user1.id } };
			const caller = aluRouter.createCaller(ctx);

			// User1 tries to submit to User2's session
			await expect(
				caller.submitAnswer({
					sessionId: user2Session.id,
					questionId: question.id,
					selectedOption: 0,
					confidence: 3,
				}),
			).rejects.toThrow();
		});

		it("should throw error for non-existent question", async () => {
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

			await expect(
				caller.submitAnswer({
					sessionId: aluSession.id,
					questionId: 99999, // Non-existent question
					selectedOption: 0,
					confidence: 3,
				}),
			).rejects.toThrow();
		});

		it("should handle duplicate answer submission gracefully", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const question = await createTestAluQuestion(alu.id, {
				num: 1,
				correctOption: 0,
			});
			const aluSession = await createTestAluSession(alu.id, user.id);

			// Create an existing answer
			await createTestAluAnswer(aluSession.id, question.id, {
				selectedOption: 0,
				isCorrect: true,
				confidence: 4,
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			// Try to submit another answer for the same question
			await expect(
				caller.submitAnswer({
					sessionId: aluSession.id,
					questionId: question.id,
					selectedOption: 1,
					confidence: 3,
				}),
			).rejects.toThrow(); // Should fail due to unique constraint
		});

		it("should handle hintUsed parameter correctly", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const question = await createTestAluQuestion(alu.id, {
				num: 1,
				correctOption: 0,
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
				selectedOption: 0,
				confidence: 5,
				hintUsed: true,
			});

			expect(result.isCorrect).toBe(true);

			// Verify hintUsed was recorded in DB
			const answer = await testDb
				.selectFrom("aluAnswers")
				.selectAll()
				.where("id", "=", result.answerId)
				.executeTakeFirst();

			expect(answer?.hintUsed).toBe(true);
		});

		it("should reject invalid confidence values", async () => {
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

			// Confidence too low
			await expect(
				caller.submitAnswer({
					sessionId: aluSession.id,
					questionId: question.id,
					selectedOption: 0,
					confidence: 0,
				}),
			).rejects.toThrow();

			// Confidence too high
			await expect(
				caller.submitAnswer({
					sessionId: aluSession.id,
					questionId: question.id,
					selectedOption: 0,
					confidence: 6,
				}),
			).rejects.toThrow();
		});
	});

	describe("submitAnswer - concurrent operations", () => {
		it("should handle rapid sequential answer submissions to different questions", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const question1 = await createTestAluQuestion(alu.id, {
				num: 1,
				correctOption: 0,
			});
			const question2 = await createTestAluQuestion(alu.id, {
				num: 2,
				correctOption: 1,
			});
			const question3 = await createTestAluQuestion(alu.id, {
				num: 3,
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

			// Submit answers in rapid succession (sequentially, but quickly)
			const results = await Promise.all([
				caller.submitAnswer({
					sessionId: aluSession.id,
					questionId: question1.id,
					selectedOption: 0,
					confidence: 3,
				}),
				caller.submitAnswer({
					sessionId: aluSession.id,
					questionId: question2.id,
					selectedOption: 1,
					confidence: 4,
				}),
				caller.submitAnswer({
					sessionId: aluSession.id,
					questionId: question3.id,
					selectedOption: 2,
					confidence: 5,
				}),
			]);

			// All should succeed
			expect(results).toHaveLength(3);
			expect(results[0].isCorrect).toBe(true);
			expect(results[1].isCorrect).toBe(true);
			expect(results[2].isCorrect).toBe(true);

			// Verify all answers were recorded correctly
			const answers = await testDb
				.selectFrom("aluAnswers")
				.selectAll()
				.where("sessionId", "=", aluSession.id)
				.execute();

			expect(answers).toHaveLength(3);
		});

		it("should properly isolate sessions from different users", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user1 = await createTestUser();
			const user2 = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const question = await createTestAluQuestion(alu.id, {
				num: 1,
				correctOption: 0,
			});

			// Create sessions for both users
			const session1 = await createTestAluSession(alu.id, user1.id);
			const session2 = await createTestAluSession(alu.id, user2.id);

			const { auth } = await import("../../../src/lib/auth");

			// User 1 submits
			const authSession1 = await createTestSession(user1);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(authSession1, user1),
			);
			const caller1 = aluRouter.createCaller({ session: { userId: user1.id } });

			const result1 = await caller1.submitAnswer({
				sessionId: session1.id,
				questionId: question.id,
				selectedOption: 0,
				confidence: 5,
			});

			// User 2 submits
			const authSession2 = await createTestSession(user2);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(authSession2, user2),
			);
			const caller2 = aluRouter.createCaller({ session: { userId: user2.id } });

			const result2 = await caller2.submitAnswer({
				sessionId: session2.id,
				questionId: question.id,
				selectedOption: 1, // Different answer
				confidence: 3,
			});

			// Both should complete independently
			expect(result1.isCorrect).toBe(true);
			expect(result2.isCorrect).toBe(false);

			// Verify answers are in separate sessions
			const answers1 = await testDb
				.selectFrom("aluAnswers")
				.selectAll()
				.where("sessionId", "=", session1.id)
				.execute();

			const answers2 = await testDb
				.selectFrom("aluAnswers")
				.selectAll()
				.where("sessionId", "=", session2.id)
				.execute();

			expect(answers1).toHaveLength(1);
			expect(answers2).toHaveLength(1);
			expect(answers1[0].selectedOption).toBe(0);
			expect(answers2[0].selectedOption).toBe(1);
		});

		it("should handle completeSession during concurrent operations", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const question1 = await createTestAluQuestion(alu.id, { num: 1 });
			const question2 = await createTestAluQuestion(alu.id, { num: 2 });
			const aluSession = await createTestAluSession(alu.id, user.id);

			// Add one answer manually
			await createTestAluAnswer(aluSession.id, question1.id, {
				isCorrect: true,
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			// Submit second answer and complete session at roughly the same time
			const [submitResult, completeResult] = await Promise.all([
				caller.submitAnswer({
					sessionId: aluSession.id,
					questionId: question2.id,
					selectedOption: 0,
					confidence: 4,
				}),
				// Small delay before completing to ensure answer goes first
				new Promise((resolve) => setTimeout(resolve, 10)).then(() =>
					caller.completeSession({ sessionId: aluSession.id }),
				),
			]);

			// Verify submit succeeded
			expect(submitResult.answerId).toBeDefined();

			// Verify complete succeeded
			expect(completeResult.completed).toBe(true);

			// Verify session is completed
			const completedSession = await testDb
				.selectFrom("aluSessions")
				.select("completedAt")
				.where("id", "=", aluSession.id)
				.executeTakeFirst();

			expect(completedSession?.completedAt).not.toBeNull();
		});
	});

	describe("nextAlu", () => {
		it("should return next ALU in same zone if available", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id);
			const alu1 = await createTestAlu(zone.id, { num: 1, name: "ALU 1" });
			const alu2 = await createTestAlu(zone.id, { num: 2, name: "ALU 2" });

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.nextAlu({
				titleSlug: title.slug,
				zoneSlug: zone.slug,
				currentAluSlug: alu1.slug,
			});

			expect(result).not.toBeNull();
			expect(result?.type).toBe("same-zone");
			expect(result?.aluSlug).toBe(alu2.slug);
			expect(result?.aluName).toBe("ALU 2");
		});

		it("should return first ALU in next zone if current zone is complete", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone1 = await createTestZone(title.id, {
				num: 1,
				name: "Zone 1",
			});
			const zone2 = await createTestZone(title.id, {
				num: 2,
				name: "Zone 2",
			});
			const alu1 = await createTestAlu(zone1.id, {
				num: 1,
				name: "Zone 1 ALU 1",
			});
			const alu2 = await createTestAlu(zone2.id, {
				num: 1,
				name: "Zone 2 ALU 1",
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.nextAlu({
				titleSlug: title.slug,
				zoneSlug: zone1.slug,
				currentAluSlug: alu1.slug,
			});

			expect(result).not.toBeNull();
			expect(result?.type).toBe("next-zone");
			expect(result?.zoneSlug).toBe(zone2.slug);
			expect(result?.zoneName).toBe("Zone 2");
			expect(result?.aluSlug).toBe(alu2.slug);
			expect(result?.aluName).toBe("Zone 2 ALU 1");
		});

		it("should return complete type if all zones are done", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id, { num: 1 });
			const alu = await createTestAlu(zone.id, { num: 1 });

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.nextAlu({
				titleSlug: title.slug,
				zoneSlug: zone.slug,
				currentAluSlug: alu.slug,
			});

			expect(result).toMatchObject({ type: "complete" });
		});

		it("should return null for invalid slugs", async () => {
			const { aluRouter } = await import("../../../src/trpc/alu");
			const user = await createTestUser();

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = aluRouter.createCaller(ctx);

			const result = await caller.nextAlu({
				titleSlug: "non-existent",
				zoneSlug: "non-existent",
				currentAluSlug: "non-existent",
			});

			expect(result).toBeNull();
		});
	});
});
