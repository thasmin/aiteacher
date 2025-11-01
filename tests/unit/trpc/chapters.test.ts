import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { checkAllLearningObjectivesCompleted } from "../../../src/trpc/chapters";
import {
	createTestChapter,
	createTestEvaluation,
	createTestFlashcard,
	createTestLearningObjective,
	createTestSession,
	createTestSubscription,
	createTestTitle,
	createTestTitlePurchase,
	createTestUser,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { testDb } from "../../db/test-db";
import { mockSession } from "./utils";

// Mock OpenAI functions
vi.mock("../../../src/lib/openai/generateFlashcardsForUser", () => ({
	default: vi.fn(),
}));

// Mock analytics
vi.mock("../../../src/lib/analytics", () => ({
	trackAnalytics: vi.fn(),
}));

// Mock Bugsnag
vi.mock("../../../postgres/utils", () => ({
	startBugsnag: vi.fn(),
	notifyBugsnag: vi.fn(),
	logError: vi.fn(),
	log: vi.fn(),
}));

describe("Chapters Router", () => {
	let mockGenerateFlashcardsForUser: any;
	let mockTrackAnalytics: any;

	beforeAll(async () => {
		await setupTestDatabase();
		// Get the mocked functions after modules are loaded
		const generateFlashcardsModule = await import(
			"../../../src/lib/openai/generateFlashcardsForUser"
		);
		mockGenerateFlashcardsForUser = vi.mocked(generateFlashcardsModule.default);

		const analyticsModule = await import("../../../src/lib/analytics");
		mockTrackAnalytics = vi.mocked(analyticsModule.trackAnalytics);
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("checkAllLearningObjectivesCompleted", () => {
		it("should return true when all LOs are completed", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo1 = await createTestLearningObjective(chapter.id);
			const lo2 = await createTestLearningObjective(chapter.id);

			await createTestEvaluation(user.id, lo1.id, {
				completedAt: new Date(),
			});
			await createTestEvaluation(user.id, lo2.id, {
				completedAt: new Date(),
			});

			const result = await checkAllLearningObjectivesCompleted(
				chapter.id,
				user.id,
			);
			expect(result).toBe(true);
		});

		it("should return false when any LO is not completed", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo1 = await createTestLearningObjective(chapter.id);
			const lo2 = await createTestLearningObjective(chapter.id);

			await createTestEvaluation(user.id, lo1.id, {
				completedAt: new Date(),
			});
			await createTestEvaluation(user.id, lo2.id, {
				completedAt: null,
			});

			const result = await checkAllLearningObjectivesCompleted(
				chapter.id,
				user.id,
			);
			expect(result).toBe(false);
		});

		it("should return false when any LO has no evaluation", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo1 = await createTestLearningObjective(chapter.id);
			await createTestLearningObjective(chapter.id);

			await createTestEvaluation(user.id, lo1.id, {
				completedAt: new Date(),
			});

			const result = await checkAllLearningObjectivesCompleted(
				chapter.id,
				user.id,
			);
			expect(result).toBe(false);
		});

		it("should return false when chapter has no learning objectives", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			const result = await checkAllLearningObjectivesCompleted(
				chapter.id,
				user.id,
			);
			expect(result).toBe(false);
		});
	});

	describe("bySlug", () => {
		it("should return chapter data when chapter exists", async () => {
			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = chaptersRouter.createCaller(ctx);

			const result = await caller.bySlug({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
			});

			expect(result).toMatchObject({
				titleId: title.id,
				titleSlug: title.slug,
				titleName: title.name,
				chapterId: chapter.id,
				chapterSlug: chapter.slug,
				chapterName: chapter.name,
			});
		});

		it("should throw NOT_FOUND when chapter does not exist", async () => {
			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const user = await createTestUser();

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = chaptersRouter.createCaller(ctx);

			await expect(
				caller.bySlug({
					titleSlug: "non-existent",
					chapterSlug: "non-existent",
				}),
			).rejects.toThrow("Chapter not found");
		});
	});

	describe("los - Access Control", () => {
		it("should return no-access when user does not have access", async () => {
			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const user = await createTestUser();
			const title = await createTestTitle();
			// Create chapter 3 (user only has access to first 2 chapters by default)
			const chapter = await createTestChapter(title.id, { num: 3 });

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = chaptersRouter.createCaller(ctx);

			const result = await caller.los({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
			});

			expect(result).toEqual({ status: "no-access" });
		});

		it("should return no-session when chapter does not exist", async () => {
			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const user = await createTestUser();

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = chaptersRouter.createCaller(ctx);

			const result = await caller.los({
				titleSlug: "non-existent",
				chapterSlug: "non-existent",
			});

			expect(result).toEqual({ status: "no-session" });
		});

		it("should grant access when user has subscription", async () => {
			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id, { num: 3 });
			const lo = await createTestLearningObjective(chapter.id);

			// Give user subscription for access
			await createTestSubscription(user.id);

			// Create default content so we don't need assessment
			await testDb
				.updateTable("learningObjectives")
				.set({ defaultLesson: "Test default lesson" })
				.where("id", "=", lo.id)
				.execute();

			// Create a default question for the LO
			await testDb
				.insertInto("questions")
				.values({
					loId: lo.id,
					text: "Test question",
					type: "short_answer",
					num: 1,
				})
				.execute();

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = chaptersRouter.createCaller(ctx);

			const result = await caller.los({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
			});

			expect(result.status).toBe("success");
		});

		it("should grant access when user has title purchase", async () => {
			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id, { num: 3 });
			const lo = await createTestLearningObjective(chapter.id);

			// Give user title purchase for access
			await createTestTitlePurchase(user.id, title.id);

			// Create default content so we don't need assessment
			await testDb
				.updateTable("learningObjectives")
				.set({ defaultLesson: "Test default lesson" })
				.where("id", "=", lo.id)
				.execute();

			// Create a default question for the LO
			await testDb
				.insertInto("questions")
				.values({
					loId: lo.id,
					text: "Test question",
					type: "short_answer",
					num: 1,
				})
				.execute();

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = chaptersRouter.createCaller(ctx);

			const result = await caller.los({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
			});

			expect(result.status).toBe("success");
		});
	});

	describe("los - Content Delivery", () => {
		it("should return no-session when no default content", async () => {
			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id, { num: 1 });
			await createTestLearningObjective(chapter.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = chaptersRouter.createCaller(ctx);

			const result = await caller.los({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
			});

			// No chapter assessments exist anymore, so this becomes no-access
			expect(result.status).toBe("no-session");
		});

		it("should return success when evaluation exists", async () => {
			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id, { num: 1 });
			const lo = await createTestLearningObjective(chapter.id);

			// Create evaluation
			await createTestEvaluation(user.id, lo.id, {
				lesson: "Test lesson",
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = chaptersRouter.createCaller(ctx);

			const result = await caller.los({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
			});

			expect(result.status).toBe("success");
			expect(result).toHaveProperty("los");
			expect(result.los).toHaveLength(1);
			expect(result.los?.[0]?.id).toBe(lo.id);
		});

		it("should return success when default content is available", async () => {
			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id, { num: 1 });
			const lo = await createTestLearningObjective(chapter.id);

			// Create default content
			await testDb
				.updateTable("learningObjectives")
				.set({ defaultLesson: "Test default lesson" })
				.where("id", "=", lo.id)
				.execute();

			// Create a default question for the LO
			await testDb
				.insertInto("questions")
				.values({
					loId: lo.id,
					text: "Test question",
					type: "short_answer",
					num: 1,
				})
				.execute();

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = chaptersRouter.createCaller(ctx);

			const result = await caller.los({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
			});

			expect(result.status).toBe("success");
			expect(result).toHaveProperty("los");
			expect(result.los).toHaveLength(1);
			expect(result.los?.[0].id).toBe(lo.id);
		});

		it("should include evaluation completion status in learning objectives", async () => {
			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id, { num: 1 });
			const lo = await createTestLearningObjective(chapter.id);

			// Create completed evaluation
			await createTestEvaluation(user.id, lo.id, {
				completedAt: new Date(),
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = chaptersRouter.createCaller(ctx);

			const result = await caller.los({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
			});

			expect(result.status).toBe("success");
			expect(result.los).toHaveLength(1);
			expect(result.los?.[0].isCompleted).toBe(true);
		});
	});

	describe("flashcards - Flashcard Generation", () => {
		it("should generate flashcards when all LOs are completed and none exist", async () => {
			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const { getSession } = await import("../../../src/lib/auth");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo1 = await createTestLearningObjective(chapter.id);
			const lo2 = await createTestLearningObjective(chapter.id);

			// Complete all LOs
			await createTestEvaluation(user.id, lo1.id, {
				completedAt: new Date(),
			});
			await createTestEvaluation(user.id, lo2.id, {
				completedAt: new Date(),
			});

			mockGenerateFlashcardsForUser.mockResolvedValue(undefined);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			// Mock getSession for getExistingFlashcards
			vi.mocked(getSession).mockResolvedValue({
				userId: user.id,
				id: session.id,
				name: user.name,
				email: user.email,
				role: user.role,
				stripeCustomerId: user.stripeCustomerId,
			});

			const ctx = { session: { userId: user.id } };
			const caller = chaptersRouter.createCaller(ctx);

			await caller.flashcards({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
			});

			expect(mockGenerateFlashcardsForUser).toHaveBeenCalledWith(
				title.id,
				chapter.id,
				user.id,
			);
		});

		it("should not generate flashcards if they already exist", async () => {
			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const { getSession } = await import("../../../src/lib/auth");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo1 = await createTestLearningObjective(chapter.id);
			const lo2 = await createTestLearningObjective(chapter.id);

			// Complete all LOs
			await createTestEvaluation(user.id, lo1.id, {
				completedAt: new Date(),
			});
			await createTestEvaluation(user.id, lo2.id, {
				completedAt: new Date(),
			});

			// Create existing flashcard
			await createTestFlashcard(chapter.id, user.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			// Mock getSession for getExistingFlashcards
			vi.mocked(getSession).mockResolvedValue({
				userId: user.id,
				id: session.id,
				name: user.name,
				email: user.email,
				role: user.role,
				stripeCustomerId: user.stripeCustomerId,
			});

			const ctx = { session: { userId: user.id } };
			const caller = chaptersRouter.createCaller(ctx);

			await caller.flashcards({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
			});

			expect(mockGenerateFlashcardsForUser).not.toHaveBeenCalled();
		});

		it("should not generate flashcards if not all LOs are completed", async () => {
			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const { getSession } = await import("../../../src/lib/auth");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo1 = await createTestLearningObjective(chapter.id);
			await createTestLearningObjective(chapter.id);

			// Only complete one LO
			await createTestEvaluation(user.id, lo1.id, {
				completedAt: new Date(),
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			// Mock getSession for getExistingFlashcards
			vi.mocked(getSession).mockResolvedValue({
				userId: user.id,
				id: session.id,
				name: user.name,
				email: user.email,
				role: user.role,
				stripeCustomerId: user.stripeCustomerId,
			});

			const ctx = { session: { userId: user.id } };
			const caller = chaptersRouter.createCaller(ctx);

			const result = await caller.flashcards({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
			});

			expect(mockGenerateFlashcardsForUser).not.toHaveBeenCalled();
			expect(result.allLOsCompleted).toBe(false);
		});

		it("should track analytics when flashcards are viewed", async () => {
			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const { getSession } = await import("../../../src/lib/auth");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			// Create existing flashcard
			await createTestFlashcard(chapter.id, user.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			// Mock getSession for getExistingFlashcards
			vi.mocked(getSession).mockResolvedValue({
				userId: user.id,
				id: session.id,
				name: user.name,
				email: user.email,
				role: user.role,
				stripeCustomerId: user.stripeCustomerId,
			});

			const ctx = { session: { userId: user.id } };
			const caller = chaptersRouter.createCaller(ctx);

			await caller.flashcards({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
			});

			expect(mockTrackAnalytics).toHaveBeenCalledWith(
				"flashcards_viewed",
				user.id,
				expect.objectContaining({
					chapterId: chapter.id,
					titleId: title.id,
					flashcardCount: expect.any(Number),
				}),
			);
		});

		it("should not track analytics when no flashcards exist", async () => {
			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const { getSession } = await import("../../../src/lib/auth");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			// Mock getSession for getExistingFlashcards
			vi.mocked(getSession).mockResolvedValue({
				userId: user.id,
				id: session.id,
				name: user.name,
				email: user.email,
				role: user.role,
				stripeCustomerId: user.stripeCustomerId,
			});

			const ctx = { session: { userId: user.id } };
			const caller = chaptersRouter.createCaller(ctx);

			await caller.flashcards({
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
			});

			expect(mockTrackAnalytics).not.toHaveBeenCalled();
		});

		it("should throw NOT_FOUND when chapter does not exist", async () => {
			const { chaptersRouter } = await import("../../../src/trpc/chapters");
			const user = await createTestUser();

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const caller = chaptersRouter.createCaller(ctx);

			await expect(
				caller.flashcards({
					titleSlug: "non-existent",
					chapterSlug: "non-existent",
				}),
			).rejects.toThrow("Chapter not found");
		});
	});
});
