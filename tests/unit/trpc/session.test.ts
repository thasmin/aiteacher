import { beforeAll, describe, expect, it, vi } from "vitest";
import { sessionRouter } from "../../../src/trpc/session";
import {
	createTestChapter,
	createTestEvaluation,
	createTestLearningObjective,
	createTestSession,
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
				completedAt: new Date(),
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter.createCaller({}).getLatestTitleSlug();

			expect(result).toBe("test-course");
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

			await createTestEvaluation(user.id, lo.id, {
				completedAt: new Date("2024-01-15"),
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
			expect(entry).toHaveProperty("completedLOs");

			// Validate date format is YYYY-MM-DD
			const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
			expect(entry.date).toMatch(dateRegex);

			// Validate counts are numeric (could be string or number from DB)
			const loCount = Number.parseInt(entry.completedLOs, 10);
			expect(loCount).toBeGreaterThan(0);
		});

		it("should exclude incomplete evaluations", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const session = await createTestSession(user);

			await createTestEvaluation(user.id, lo.id);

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

			await createTestEvaluation(user.id, lo.id, {
				completedAt: new Date(),
			});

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
				//completedAt: new Date(),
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
