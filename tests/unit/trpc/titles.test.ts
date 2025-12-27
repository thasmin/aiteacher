import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { titlesRouter } from "../../../src/trpc/titles";
import {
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
import { mockSession } from "./utils";

// Mock Stripe client
vi.mock("../../../src/lib/stripe", () => ({
	getStripeClient: vi.fn(),
	getTitleCheckoutUrl: vi.fn(),
}));

describe("Titles tRPC Router", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("list procedure", () => {
		it("should return all titles ordered by ord", async () => {
			const title1 = await createTestTitle({
				name: "Title 1",
				slug: "title-1",
				ord: 1,
			});
			const title2 = await createTestTitle({
				name: "Title 2",
				slug: "title-2",
				ord: 2,
			});

			const caller = titlesRouter.createCaller({});
			const result = await caller.list();

			expect(result).toContainEqual(
				expect.objectContaining({
					id: title1.id,
					name: "Title 1",
					slug: "title-1",
				}),
			);
			expect(result).toContainEqual(
				expect.objectContaining({
					id: title2.id,
					name: "Title 2",
					slug: "title-2",
				}),
			);
			// Verify ordering
			const idx1 = result.findIndex((t) => t.id === title1.id);
			const idx2 = result.findIndex((t) => t.id === title2.id);
			expect(idx1).toBeLessThan(idx2);
		});

		it("should return empty array when no titles exist", async () => {
			const caller = titlesRouter.createCaller({});
			const result = await caller.list();

			expect(Array.isArray(result)).toBe(true);
		});

		it("should include color field in response", async () => {
			const title = await createTestTitle({
				color: "#FF5733",
			});

			const caller = titlesRouter.createCaller({});
			const result = await caller.list();

			const foundTitle = result.find((t) => t.id === title.id);
			expect(foundTitle?.color).toBe("#FF5733");
		});
	});

	describe("listWithChapters procedure", () => {
		it("should return titles with their chapters", async () => {
			const title = await createTestTitle({
				slug: "title-with-chapters",
			});
			await createTestChapter(title.id, {
				name: "Chapter 1",
				num: 1,
			});
			await createTestChapter(title.id, {
				name: "Chapter 2",
				num: 2,
			});

			const caller = titlesRouter.createCaller({});
			const result = await caller.listWithChapters();

			const foundTitle = result.find((t) => t.id === title.id);
			expect(foundTitle).toBeDefined();
			expect(foundTitle?.chapters).toHaveLength(2);
			expect(foundTitle?.chapters[0].name).toBe("Chapter 1");
			expect(foundTitle?.chapters[1].name).toBe("Chapter 2");
		});

		it("should order chapters by num", async () => {
			const title = await createTestTitle();
			await createTestChapter(title.id, { num: 3 });
			await createTestChapter(title.id, { num: 1 });
			await createTestChapter(title.id, { num: 2 });

			const caller = titlesRouter.createCaller({});
			const result = await caller.listWithChapters();

			const foundTitle = result.find((t) => t.id === title.id);
			expect(foundTitle?.chapters[0].num).toBe(1);
			expect(foundTitle?.chapters[1].num).toBe(2);
			expect(foundTitle?.chapters[2].num).toBe(3);
		});

		it("should include tags in response", async () => {
			const title = await createTestTitle({
				tags: ["tag1", "tag2"],
			});
			// Need at least one chapter for the title to appear in listWithChapters
			await createTestChapter(title.id);

			const caller = titlesRouter.createCaller({});
			const result = await caller.listWithChapters();

			const foundTitle = result.find((t) => t.id === title.id);
			expect(foundTitle).toBeDefined();
			expect(foundTitle?.tags).toEqual(["tag1", "tag2"]);
		});
	});

	describe("bySlug procedure", () => {
		it("should return title by slug", async () => {
			await createTestTitle({
				slug: "math-101",
				price: 2999,
				currency: "USD",
			});

			const caller = titlesRouter.createCaller({});
			const result = await caller.bySlug({ slug: "math-101" });

			expect(result).toEqual(
				expect.objectContaining({
					slug: "math-101",
					price: 2999,
					currency: "USD",
				}),
			);
		});

		it("should include all title fields", async () => {
			await createTestTitle({
				slug: "complete-title",
				name: "Complete Title",
				color: "#FF0000",
			});

			const caller = titlesRouter.createCaller({});
			const result = await caller.bySlug({ slug: "complete-title" });

			expect(result).toHaveProperty("id");
			expect(result).toHaveProperty("slug");
			expect(result).toHaveProperty("name");
			expect(result).toHaveProperty("ord");
			expect(result).toHaveProperty("color");
			expect(result).toHaveProperty("tags");
			expect(result).toHaveProperty("price");
			expect(result).toHaveProperty("currency");
			expect(result).toHaveProperty("stripeProductId");
		});
	});

	describe("assessments procedure", () => {
		describe("for anonymous users", () => {
			it("should return assessments without user-specific data", async () => {
				const title = await createTestTitle();
				const chapter1 = await createTestChapter(title.id, { num: 1 });
				const chapter2 = await createTestChapter(title.id, { num: 2 });
				await createTestLearningObjective(chapter1.id);
				await createTestLearningObjective(chapter2.id);

				const { auth } = await import("../../../src/lib/auth");
				const mockGetSession = vi.mocked(auth.api.getSession);
				mockGetSession.mockResolvedValue(null);

				const caller = titlesRouter.createCaller({});
				const result = await caller.assessments({ slug: title.slug });

				expect(result).toHaveLength(2);
				expect(result[0]).toEqual(
					expect.objectContaining({
						hasAccess: true, // Chapter 1 has access
						los: expect.any(Array),
					}),
				);
				expect(result[1]).toEqual(
					expect.objectContaining({
						hasAccess: false, // Chapter 2 doesn't have access
						los: expect.any(Array),
					}),
				);
			});

			it("should only allow access to first chapter for anonymous users", async () => {
				const title = await createTestTitle();
				await createTestChapter(title.id, { num: 1 });
				await createTestChapter(title.id, { num: 2 });

				const { auth } = await import("../../../src/lib/auth");
				const mockGetSession = vi.mocked(auth.api.getSession);
				mockGetSession.mockResolvedValue(null);

				const caller = titlesRouter.createCaller({});
				const result = await caller.assessments({ slug: title.slug });

				expect(result[0].hasAccess).toBe(true);
				expect(result[1].hasAccess).toBe(false);
			});

			it("should allow access to Chapter 0 for anonymous users", async () => {
				const title = await createTestTitle();
				await createTestChapter(title.id, { num: 0, name: "Getting Started" });
				await createTestChapter(title.id, { num: 1 });
				await createTestChapter(title.id, { num: 2 });

				const { auth } = await import("../../../src/lib/auth");
				const mockGetSession = vi.mocked(auth.api.getSession);
				mockGetSession.mockResolvedValue(null);

				const caller = titlesRouter.createCaller({});
				const result = await caller.assessments({ slug: title.slug });

				// Chapter 0 (num <= 1) should have access
				expect(result[0].num).toBe(0);
				expect(result[0].hasAccess).toBe(true);

				// Chapter 1 (num <= 1) should have access
				expect(result[1].num).toBe(1);
				expect(result[1].hasAccess).toBe(true);

				// Chapter 2 (num > 1) should not have access
				expect(result[2].num).toBe(2);
				expect(result[2].hasAccess).toBe(false);
			});

			it("should order chapters correctly with Chapter 0 first", async () => {
				const title = await createTestTitle();
				// Create chapters out of order to verify sorting
				await createTestChapter(title.id, { num: 2 });
				await createTestChapter(title.id, { num: 0 });
				await createTestChapter(title.id, { num: 1 });

				const { auth } = await import("../../../src/lib/auth");
				const mockGetSession = vi.mocked(auth.api.getSession);
				mockGetSession.mockResolvedValue(null);

				const caller = titlesRouter.createCaller({});
				const result = await caller.assessments({ slug: title.slug });

				expect(result[0].num).toBe(0);
				expect(result[1].num).toBe(1);
				expect(result[2].num).toBe(2);
			});
		});

		describe("for authenticated users", () => {
			it("should return empty results for user with no assessments", async () => {
				const user = await createTestUser();
				const session = await createTestSession(user);
				const title = await createTestTitle();
				// Use chapter 1 which has default access
				await createTestChapter(title.id, { num: 1 });

				const { auth } = await import("../../../src/lib/auth");
				const mockGetSession = vi.mocked(auth.api.getSession);
				mockGetSession.mockResolvedValue(mockSession(session, user));

				const caller = titlesRouter.createCaller({});
				const result = await caller.assessments({ slug: title.slug });

				expect(result).toHaveLength(1);
				expect(result[0]).toEqual(
					expect.objectContaining({
						hasAccess: true,
						los: expect.any(Array),
					}),
				);
			});
		});
	});

	describe("progress procedure", () => {
		it("should require authentication", async () => {
			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(null);

			const caller = titlesRouter.createCaller({});

			await expect(caller.progress({ slug: "any-slug" })).rejects.toThrow(
				"UNAUTHORIZED",
			);
		});

		it("should return suggest-lo status when user has no activity", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id, { num: 1 });
			const lo = await createTestLearningObjective(chapter.id);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = titlesRouter.createCaller({});
			const result = await caller.progress({ slug: title.slug });

			expect(result).toEqual(
				expect.objectContaining({
					status: "suggest-lo",
					chapterSlug: chapter.slug,
					chapterName: chapter.name,
					loName: lo.name,
					loSlug: lo.slug,
				}),
			);
		});

		it("should return chapterNum 0 when suggesting Chapter 0 learning objective", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();
			const chapter0 = await createTestChapter(title.id, {
				num: 0,
				name: "Getting Started",
			});
			await createTestLearningObjective(chapter0.id, {
				name: "How It Works",
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = titlesRouter.createCaller({});
			const result = await caller.progress({ slug: title.slug });

			expect(result).toEqual(
				expect.objectContaining({
					status: "suggest-lo",
					chapterNum: 0,
					chapterName: "Getting Started",
					loName: "How It Works",
				}),
			);
		});

		it("should return correct chapterNum when there are both Chapter 0 and Chapter 1", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();
			// Chapter 0 exists but Chapter 1 should still be suggested first if user completed Chapter 0
			const chapter0 = await createTestChapter(title.id, { num: 0 });
			const lo0 = await createTestLearningObjective(chapter0.id);
			const chapter1 = await createTestChapter(title.id, { num: 1 });
			const lo1 = await createTestLearningObjective(chapter1.id);

			// Complete Chapter 0's LO
			const evl = await createTestEvaluation(user.id, lo0.id, {
				completedAt: new Date(),
				knowledgeGap: null,
			});
			const q = await createTestQuestion(evl.id);
			await createTestAnswer(q.id, user.id, {
				isCorrect: true,
				selectedOption: 0,
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = titlesRouter.createCaller({});
			const result = await caller.progress({ slug: title.slug });

			expect(result).toEqual(
				expect.objectContaining({
					status: "suggest-lo",
					chapterNum: 1,
					loId: lo1.id,
				}),
			);
		});

		it("should return no-chapter status when title has no chapters", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = titlesRouter.createCaller({});
			const result = await caller.progress({ slug: title.slug });

			expect(result).toEqual(
				expect.objectContaining({
					status: "no-chapter",
				}),
			);
		});

		it("should include title information in response", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle({
				price: 2999,
			});
			await createTestChapter(title.id);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = titlesRouter.createCaller({});
			const result = await caller.progress({ slug: title.slug });

			if ("common" in result) {
				expect(result.common).toEqual(
					expect.objectContaining({
						titleId: title.id,
						titleName: title.name,
						titlePrice: 2999,
					}),
				);
			}
		});

		it("should return all-done status when user completed everything", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id, { num: 1 });
			const lo = await createTestLearningObjective(chapter.id);
			const evl = await createTestEvaluation(user.id, lo.id, {
				completedAt: new Date(),
				knowledgeGap: null,
			});
			const q = await createTestQuestion(evl.id);
			await createTestAnswer(q.id, user.id, {
				isCorrect: true,
				selectedOption: 0,
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = titlesRouter.createCaller({});
			const result = await caller.progress({ slug: title.slug });

			expect(result).toEqual(
				expect.objectContaining({
					status: "all-done",
					common: expect.any(Object),
				}),
			);
		});
	});

	describe("syncStripePrice mutation", () => {
		it("should require authentication", async () => {
			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(null);

			const caller = titlesRouter.createCaller({});

			await expect(
				caller.syncStripePrice({ slug: "any-slug" }),
			).rejects.toThrow("UNAUTHORIZED");
		});

		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = titlesRouter.createCaller({});

			await expect(
				caller.syncStripePrice({ slug: "any-slug" }),
			).rejects.toThrow("FORBIDDEN");
		});

		it("should throw NOT_FOUND for non-existent title", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = titlesRouter.createCaller({});

			await expect(
				caller.syncStripePrice({ slug: "non-existent" }),
			).rejects.toThrow("NOT_FOUND");
		});

		it("should throw BAD_REQUEST if no stripeProductId", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle({
				slug: "no-stripe-id",
			});

			// Set stripeProductId to null
			await testDb
				.updateTable("titles")
				.set({ stripeProductId: null })
				.where("id", "=", title.id)
				.execute();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = titlesRouter.createCaller({});

			await expect(
				caller.syncStripePrice({ slug: "no-stripe-id" }),
			).rejects.toThrow("No Stripe product ID set for this title");
		});
	});

	describe("updatePrice mutation", () => {
		it("should require authentication", async () => {
			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(null);

			const caller = titlesRouter.createCaller({});

			await expect(
				caller.updatePrice({
					slug: "any-slug",
					price: 2999,
					currency: "USD",
				}),
			).rejects.toThrow("UNAUTHORIZED");
		});

		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = titlesRouter.createCaller({});

			await expect(
				caller.updatePrice({
					slug: "any-slug",
					price: 2999,
					currency: "USD",
				}),
			).rejects.toThrow("FORBIDDEN");
		});

		it("should throw NOT_FOUND for non-existent title", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = titlesRouter.createCaller({});

			await expect(
				caller.updatePrice({
					slug: "non-existent",
					price: 2999,
					currency: "USD",
				}),
			).rejects.toThrow("NOT_FOUND");
		});

		it("should validate currency length", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			await createTestTitle({ slug: "valid-title" });

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = titlesRouter.createCaller({});

			// Currency must be exactly 3 characters
			await expect(
				caller.updatePrice({
					slug: "valid-title",
					price: 2999,
					currency: "US",
				}),
			).rejects.toThrow();

			await expect(
				caller.updatePrice({
					slug: "valid-title",
					price: 2999,
					currency: "USDA",
				}),
			).rejects.toThrow();
		});

		it("should validate price is positive integer", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			await createTestTitle({ slug: "valid-title" });

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = titlesRouter.createCaller({});

			await expect(
				caller.updatePrice({
					slug: "valid-title",
					price: 0,
					currency: "USD",
				}),
			).rejects.toThrow();

			await expect(
				caller.updatePrice({
					slug: "valid-title",
					price: -100,
					currency: "USD",
				}),
			).rejects.toThrow();
		});
	});

	describe("getCheckoutUrl mutation", () => {
		it("should require authentication", async () => {
			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(null);

			const caller = titlesRouter.createCaller({});

			await expect(caller.getCheckoutUrl({ titleId: 1 })).rejects.toThrow(
				"UNAUTHORIZED",
			);
		});

		it("should return checkout URL for authenticated user", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle({
				price: 2999,
				currency: "USD",
			});

			const { getTitleCheckoutUrl } = await import("../../../src/lib/stripe");
			const mockGetCheckoutUrl = vi.mocked(getTitleCheckoutUrl);
			mockGetCheckoutUrl.mockResolvedValue("https://checkout.stripe.com/test");

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = titlesRouter.createCaller({});
			const result = await caller.getCheckoutUrl({ titleId: title.id });

			expect(result).toEqual({ url: "https://checkout.stripe.com/test" });
			expect(mockGetCheckoutUrl).toHaveBeenCalledWith(user.id, title.id);
		});

		it("should throw error when checkout URL creation fails", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();

			const { getTitleCheckoutUrl } = await import("../../../src/lib/stripe");
			const mockGetCheckoutUrl = vi.mocked(getTitleCheckoutUrl);
			mockGetCheckoutUrl.mockResolvedValue(null);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = titlesRouter.createCaller({});

			await expect(
				caller.getCheckoutUrl({ titleId: title.id }),
			).rejects.toThrow("Failed to create checkout session");
		});
	});
});
