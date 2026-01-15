import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { titlesRouter } from "../../../src/trpc/titles";
import {
	createTestAlu,
	createTestSession,
	createTestTitle,
	createTestUser,
	createTestZone,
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

	describe("listWithZones procedure", () => {
		it("should return titles with their zones", async () => {
			const title = await createTestTitle({
				slug: "title-with-zones",
			});
			const zone1 = await createTestZone(title.id, {
				name: "Zone 1",
				num: 1,
			});
			const zone2 = await createTestZone(title.id, {
				name: "Zone 2",
				num: 2,
			});
			// Create ALUs with content (required for zones to show up)
			await createTestAlu(zone1.id, { scenario: "Scenario 1" });
			await createTestAlu(zone2.id, { scenario: "Scenario 2" });

			const caller = titlesRouter.createCaller({});
			const result = await caller.listWithZones();

			const foundTitle = result.find((t) => t.id === title.id);
			expect(foundTitle).toBeDefined();
			expect(foundTitle?.zones).toHaveLength(2);
			expect(foundTitle?.zones[0].name).toBe("Zone 1");
			expect(foundTitle?.zones[1].name).toBe("Zone 2");
		});

		it("should order zones by num", async () => {
			const title = await createTestTitle();
			const zone3 = await createTestZone(title.id, { num: 3 });
			const zone1 = await createTestZone(title.id, { num: 1 });
			const zone2 = await createTestZone(title.id, { num: 2 });
			// Create ALUs with content
			await createTestAlu(zone1.id, { scenario: "S1" });
			await createTestAlu(zone2.id, { scenario: "S2" });
			await createTestAlu(zone3.id, { scenario: "S3" });

			const caller = titlesRouter.createCaller({});
			const result = await caller.listWithZones();

			const foundTitle = result.find((t) => t.id === title.id);
			expect(foundTitle?.zones[0].num).toBe(1);
			expect(foundTitle?.zones[1].num).toBe(2);
			expect(foundTitle?.zones[2].num).toBe(3);
		});

		it("should include tags in response", async () => {
			const title = await createTestTitle({
				tags: ["tag1", "tag2"],
			});
			// Need at least one zone with an ALU for the title to appear
			const zone = await createTestZone(title.id);
			await createTestAlu(zone.id, { scenario: "S" });

			const caller = titlesRouter.createCaller({});
			const result = await caller.listWithZones();

			const foundTitle = result.find((t) => t.id === title.id);
			expect(foundTitle).toBeDefined();
			expect(foundTitle?.tags).toEqual(["tag1", "tag2"]);
		});

		it("should not include zones with only shell ALUs", async () => {
			const title = await createTestTitle();
			const zone1 = await createTestZone(title.id, { num: 1 });
			const zone2 = await createTestZone(title.id, { num: 2 });
			// Zone 1 has complete ALU
			await createTestAlu(zone1.id, { scenario: "Complete ALU" });
			// Zone 2 has only shell ALU (no scenario)
			await testDb
				.insertInto("alus")
				.values({
					zoneId: zone2.id,
					name: "Shell ALU",
					slug: "shell-alu",
					num: 1,
					scenario: null,
				})
				.execute();

			const caller = titlesRouter.createCaller({});
			const result = await caller.listWithZones();

			const foundTitle = result.find((t) => t.id === title.id);
			expect(foundTitle?.zones).toHaveLength(1);
			expect(foundTitle?.zones[0].id).toBe(zone1.id);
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

	describe("zones procedure", () => {
		it("should return zones for anonymous users", async () => {
			const title = await createTestTitle();
			const zone = await createTestZone(title.id, {
				name: "Test Zone",
				description: "Test description",
			});
			await createTestAlu(zone.id, { scenario: "Scenario" });

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(null);

			const caller = titlesRouter.createCaller({});
			const result = await caller.zones({ slug: title.slug });

			expect(result).toHaveLength(1);
			expect(result[0]).toEqual(
				expect.objectContaining({
					name: "Test Zone",
					description: "Test description",
					titleSlug: title.slug,
				}),
			);
			expect(result[0].alus[0].isCompleted).toBe(false);
		});

		it("should return zones with completion status for authenticated users", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id, { scenario: "Scenario" });

			// Create completed session for one ALU
			await testDb
				.insertInto("aluSessions")
				.values({
					userId: user.id,
					aluId: alu.id,
					startedAt: new Date(),
					completedAt: new Date(),
				})
				.execute();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = titlesRouter.createCaller({});
			const result = await caller.zones({ slug: title.slug });

			expect(result[0].alus[0].isCompleted).toBe(true);
		});

		it("should order zones by num", async () => {
			const title = await createTestTitle();
			const zone3 = await createTestZone(title.id, { num: 3 });
			const zone1 = await createTestZone(title.id, { num: 1 });
			const zone2 = await createTestZone(title.id, { num: 2 });
			await createTestAlu(zone1.id, { scenario: "S1" });
			await createTestAlu(zone2.id, { scenario: "S2" });
			await createTestAlu(zone3.id, { scenario: "S3" });

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(null);

			const caller = titlesRouter.createCaller({});
			const result = await caller.zones({ slug: title.slug });

			expect(result[0].num).toBe(1);
			expect(result[1].num).toBe(2);
			expect(result[2].num).toBe(3);
		});

		it("should not include shell ALUs", async () => {
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			// Complete ALU
			await createTestAlu(zone.id, { num: 1, scenario: "Complete scenario" });
			// Shell ALU (no scenario)
			await testDb
				.insertInto("alus")
				.values({
					zoneId: zone.id,
					name: "Shell ALU",
					slug: "shell-alu",
					num: 2,
					scenario: null,
				})
				.execute();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(null);

			const caller = titlesRouter.createCaller({});
			const result = await caller.zones({ slug: title.slug });

			expect(result[0].alus).toHaveLength(1);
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
