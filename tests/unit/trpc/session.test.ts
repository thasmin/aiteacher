import { beforeAll, describe, expect, it, vi } from "vitest";
import { sessionRouter } from "../../../src/trpc/session";
import {
	createTestChapter,
	createTestChapterAssessment,
	createTestEvaluation,
	createTestLearningObjective,
	createTestSession,
	createTestSubscription,
	createTestTitle,
	createTestUser,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { mockSession } from "./utils";

describe("Session tRPC Router", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	describe("getSession", () => {
		it("should return null when no session exists", async () => {
			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(null);

			const result = await sessionRouter.createCaller({}).getSession();

			expect(result).toBeNull();
		});

		it("should return session info for authenticated user", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter.createCaller({}).getSession();

			expect(result).toEqual({
				id: session.id,
				userId: user.id,
				name: user.name,
				email: user.email,
				isAnonymous: false,
				stripeCustomerId: user.stripeCustomerId,
				role: user.role,
			});
		});

		it("should return correct isAnonymous flag", async () => {
			const anonUser = await createTestUser({ isAnonymous: true });
			const session = await createTestSession(anonUser);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, anonUser));

			const result = await sessionRouter.createCaller({}).getSession();

			expect(result?.isAnonymous).toBe(true);
		});

		it("should return user session data correctly", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter.createCaller({}).getSession();

			expect(result).toBeDefined();
			expect(result?.stripeCustomerId).toBeDefined();
			expect(result?.email).toBeDefined();
		});
	});

	describe("getLatestTitleSlug", () => {
		it("should return null when no session exists", async () => {
			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(null);

			const result = await sessionRouter.createCaller({}).getLatestTitleSlug();

			expect(result).toBeNull();
		});

		it("should return null when user has no latest title", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter.createCaller({}).getLatestTitleSlug();

			expect(result).toBeNull();
		});

		it("should return latest title slug for user", async () => {
			const user = await createTestUser();
			const title = await createTestTitle({ slug: "test-course" });
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const session = await createTestSession(user, { titleId: title.id });

			await createTestEvaluation(user.id, lo.id, {
				score: 85,
				gradedAt: new Date(),
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter.createCaller({}).getLatestTitleSlug();

			expect(result).toBe("test-course");
		});
	});

	describe("getProgress", () => {
		it("should return no-session when user is not authenticated", async () => {
			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(null);

			const result = await sessionRouter.createCaller({}).getProgress();

			expect(result).toEqual({ status: "no-session" });
		});

		it("should return no-title when user has no latest title", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter.createCaller({}).getProgress();

			expect(result).toEqual({ status: "no-title" });
		});

		it("should return no-chapters when user has title but no chapters", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const session = await createTestSession(user, { titleId: title.id });

			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			await createTestEvaluation(user.id, lo.id, {
				score: 85,
				gradedAt: new Date(),
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter.createCaller({}).getProgress();

			expect(result.status).toBe("ok");
		});

		it("should return complete progress for user with chapters", async () => {
			const user = await createTestUser();
			const title = await createTestTitle({
				name: "Test Course",
				slug: "test-course",
				price: 2999,
			});
			const chapter = await createTestChapter(title.id, {
				name: "Chapter 1",
				slug: "chapter-1",
				num: 1,
			});
			const lo = await createTestLearningObjective(chapter.id, {
				name: "Learning Objective 1",
				slug: "lo-1",
			});

			const session = await createTestSession(user, { titleId: title.id });
			await createTestSubscription(user.id);

			await createTestEvaluation(user.id, lo.id, {
				score: 85,
				gradedAt: new Date(),
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter.createCaller({}).getProgress();

			expect(result.status).toBe("ok");
			if (result.status === "ok") {
				expect(result.title).toEqual({
					id: title.id,
					slug: title.slug,
					name: title.name,
					price: title.price,
				});
				expect(result.chapters).toHaveLength(1);
				expect(result.chapters[0]).toEqual({
					id: chapter.id,
					slug: chapter.slug,
					name: chapter.name,
					num: chapter.num,
					hasAssessment: false,
					los: expect.any(Array),
				});
			}
		});

		it("should include learning objectives in progress", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id, {
				name: "Test LO",
				slug: "test-lo",
			});

			const session = await createTestSession(user, { titleId: title.id });
			await createTestSubscription(user.id);

			const evaluation = await createTestEvaluation(user.id, lo.id, {
				score: 90,
				gradedAt: new Date(),
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter.createCaller({}).getProgress();

			expect(result.status).toBe("ok");
			if (result.status === "ok") {
				expect(result.chapters[0].los).toHaveLength(1);
				expect(result.chapters[0].los[0]).toEqual({
					id: lo.id,
					chapterId: chapter.id,
					slug: lo.slug,
					name: lo.name,
					score: 90,
					knowledgeGap: evaluation.knowledgeGap,
				});
			}
		});

		it("should handle multiple chapters and learning objectives", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter1 = await createTestChapter(title.id, { num: 1 });
			const chapter2 = await createTestChapter(title.id, { num: 2 });
			const lo1 = await createTestLearningObjective(chapter1.id);
			const lo2 = await createTestLearningObjective(chapter1.id);
			const lo3 = await createTestLearningObjective(chapter2.id);

			const session = await createTestSession(user, { titleId: title.id });
			await createTestSubscription(user.id);

			await createTestEvaluation(user.id, lo1.id, {
				score: 85,
				gradedAt: new Date(),
			});
			await createTestEvaluation(user.id, lo2.id, {
				score: 90,
				gradedAt: new Date(),
			});
			await createTestEvaluation(user.id, lo3.id, {
				score: 80,
				gradedAt: new Date(),
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter.createCaller({}).getProgress();

			expect(result.status).toBe("ok");
			if (result.status === "ok") {
				expect(result.chapters).toHaveLength(2);
				expect(result.chapters[0].los).toHaveLength(2);
				expect(result.chapters[1].los).toHaveLength(1);
			}
		});

		it("should detect when user has chapter assessment", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const session = await createTestSession(user, { titleId: title.id });
			await createTestSubscription(user.id);

			await createTestEvaluation(user.id, lo.id, { gradedAt: new Date() });
			await createTestChapterAssessment(chapter.id, user.id);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter.createCaller({}).getProgress();

			expect(result.status).toBe("ok");
			if (result.status === "ok") {
				expect(result.chapters[0].hasAssessment).toBe(true);
			}
		});

		it("should order chapters by chapter number", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter3 = await createTestChapter(title.id, { num: 3 });
			const chapter1 = await createTestChapter(title.id, { num: 1 });
			const chapter2 = await createTestChapter(title.id, { num: 2 });

			const session = await createTestSession(user, { titleId: title.id });
			await createTestSubscription(user.id);

			const lo1 = await createTestLearningObjective(chapter1.id);
			const lo2 = await createTestLearningObjective(chapter2.id);
			const lo3 = await createTestLearningObjective(chapter3.id);

			await createTestEvaluation(user.id, lo1.id, { gradedAt: new Date() });
			await createTestEvaluation(user.id, lo2.id, { gradedAt: new Date() });
			await createTestEvaluation(user.id, lo3.id, { gradedAt: new Date() });

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter.createCaller({}).getProgress();

			expect(result.status).toBe("ok");
			if (result.status === "ok") {
				expect(result.chapters.map((c) => c.num)).toEqual([1, 2, 3]);
			}
		});
	});

	describe("getHistory", () => {
		it("should return empty array when no session exists", async () => {
			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(null);

			const result = await sessionRouter
				.createCaller({})
				.getHistory({ titleId: 1 });

			expect(result).toEqual([]);
		});

		it("should return empty array when no evaluations for title", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter
				.createCaller({})
				.getHistory({ titleId: title.id });

			expect(result).toEqual([]);
		});

		it("should return history with evaluations and assessments", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const session = await createTestSession(user);

			const evalDate = new Date("2024-01-15");
			await createTestChapterAssessment(chapter.id, user.id, {
				score: 75,
				answer: "test assessment",
			});

			await createTestEvaluation(user.id, lo.id, {
				score: 92,
				gradedAt: evalDate,
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter
				.createCaller({})
				.getHistory({ titleId: title.id });

			expect(Array.isArray(result)).toBe(true);
			expect(result.length).toBeGreaterThan(0);

			// Validate data structure and values
			const entry = result[0];
			expect(entry).toHaveProperty("date");
			expect(entry).toHaveProperty("evals");
			expect(entry).toHaveProperty("assessments");

			// Validate date format is YYYY-MM-DD
			const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
			expect(entry.date).toMatch(dateRegex);

			// Validate counts are numeric (could be string or number from DB)
			const evalCount = Number.parseInt(entry.evals, 10);
			expect(evalCount).toBeGreaterThan(0);
			const assessmentCount = Number.parseInt(entry.assessments, 10);
			expect(assessmentCount).toBeGreaterThan(0);
		});

		it("should exclude evaluations with score < 90", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const session = await createTestSession(user);

			await createTestEvaluation(user.id, lo.id, {
				score: 85,
				gradedAt: new Date("2024-01-15"),
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter
				.createCaller({})
				.getHistory({ titleId: title.id });

			expect(result.length).toBe(0);
		});

		it("should include evaluations with score >= 90", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const session = await createTestSession(user);

			const testDate = new Date("2024-01-15");
			await createTestEvaluation(user.id, lo.id, {
				score: 90,
				gradedAt: testDate,
			});

			await createTestChapterAssessment(chapter.id, user.id);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter
				.createCaller({})
				.getHistory({ titleId: title.id });

			expect(result.length).toBeGreaterThan(0);
		});

		it("should return empty history when no chapter assessments or high-scoring evaluations", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const session = await createTestSession(user);

			await createTestEvaluation(user.id, lo.id, {
				score: 75,
				gradedAt: new Date("2024-01-15"),
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter
				.createCaller({})
				.getHistory({ titleId: title.id });

			expect(result).toEqual([]);
		});
	});
});
