import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createTestAlu,
	createTestAluSession,
	createTestSession,
	createTestTitle,
	createTestTitlePurchase,
	createTestUser,
	createTestZone,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { testDb } from "../../db/test-db";
import { mockSession } from "./utils";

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
		await testDb.selectFrom("zones").select("id").limit(1).execute();
		return true;
	} catch {
		return false;
	}
}

const aluTablesExistPromise = checkAluTablesExist();

describe("Zones Router", () => {
	beforeAll(async () => {
		const aluTablesExist = await aluTablesExistPromise;
		if (aluTablesExist) {
			await setupTestDatabase();
		}
	});

	beforeEach(async ({ skip }) => {
		const aluTablesExist = await aluTablesExistPromise;
		if (!aluTablesExist) {
			skip();
			return;
		}
		vi.clearAllMocks();
	});

	describe("byTitle", () => {
		it("should return zones for a title with ALU counts", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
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
				description: "First zone",
			});
			const zone2 = await createTestZone(title.id, {
				num: 2,
				name: "Zone 2",
				description: "Second zone",
			});
			await createTestAlu(zone1.id, { num: 1 });
			await createTestAlu(zone1.id, { num: 2 });
			await createTestAlu(zone2.id, { num: 1 });

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = zonesRouter.createCaller(ctx);

			const result = await caller.byTitle({ titleSlug: title.slug });

			expect(result.title.id).toBe(title.id);
			expect(result.zones).toHaveLength(2);
			expect(result.zones[0].name).toBe("Zone 1");
			expect(result.zones[0].aluCount).toBe(2);
			expect(result.zones[1].name).toBe("Zone 2");
			expect(result.zones[1].aluCount).toBe(1);
		});

		it("should return completion status per zone", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
			const user = await createTestUser();
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id, { num: 1 });
			const alu1 = await createTestAlu(zone.id, { num: 1 });
			const alu2 = await createTestAlu(zone.id, { num: 2 });

			// Complete only one ALU
			await createTestAluSession(alu1.id, user.id, {
				completedAt: new Date(),
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = zonesRouter.createCaller(ctx);

			const result = await caller.byTitle({ titleSlug: title.slug });

			expect(result.zones[0].aluCount).toBe(2);
			expect(result.zones[0].completedAluCount).toBe(1);
			expect(result.zones[0].isComplete).toBe(false);
		});

		it("should mark zone as complete when all ALUs are completed", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
			const user = await createTestUser();
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id, { num: 1 });
			const alu1 = await createTestAlu(zone.id, { num: 1 });
			const alu2 = await createTestAlu(zone.id, { num: 2 });

			// Complete both ALUs
			await createTestAluSession(alu1.id, user.id, {
				completedAt: new Date(),
			});
			await createTestAluSession(alu2.id, user.id, {
				completedAt: new Date(),
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = zonesRouter.createCaller(ctx);

			const result = await caller.byTitle({ titleSlug: title.slug });

			expect(result.zones[0].completedAluCount).toBe(2);
			expect(result.zones[0].isComplete).toBe(true);
		});

		it("should throw NOT_FOUND for invalid title", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
			const user = await createTestUser();

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = zonesRouter.createCaller(ctx);

			await expect(
				caller.byTitle({ titleSlug: "non-existent" }),
			).rejects.toThrow("Title not found");
		});

		it("should order zones by num", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
			const user = await createTestUser();
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();

			// Create zones out of order
			await createTestZone(title.id, { num: 3, name: "Zone 3" });
			await createTestZone(title.id, { num: 1, name: "Zone 1" });
			await createTestZone(title.id, { num: 2, name: "Zone 2" });

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = zonesRouter.createCaller(ctx);

			const result = await caller.byTitle({ titleSlug: title.slug });

			expect(result.zones[0].name).toBe("Zone 1");
			expect(result.zones[1].name).toBe("Zone 2");
			expect(result.zones[2].name).toBe("Zone 3");
		});

		it("should return empty zones array for title with no zones", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
			const user = await createTestUser();
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = zonesRouter.createCaller(ctx);

			const result = await caller.byTitle({ titleSlug: title.slug });

			expect(result.zones).toHaveLength(0);
		});
	});

	describe("detail", () => {
		it("should return zone with ALUs and completion status", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
			const user = await createTestUser();
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id, {
				name: "Test Zone",
				description: "Zone description",
			});
			const alu1 = await createTestAlu(zone.id, { num: 1, name: "ALU 1" });
			const alu2 = await createTestAlu(zone.id, { num: 2, name: "ALU 2" });

			// Complete first ALU
			await createTestAluSession(alu1.id, user.id, {
				completedAt: new Date(),
			});
			// Start but don't complete second ALU
			await createTestAluSession(alu2.id, user.id, {
				completedAt: null,
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = zonesRouter.createCaller(ctx);

			const result = await caller.detail({
				titleSlug: title.slug,
				zoneSlug: zone.slug,
			});

			expect(result.zone.name).toBe("Test Zone");
			expect(result.zone.description).toBe("Zone description");
			expect(result.title.id).toBe(title.id);
			expect(result.alus).toHaveLength(2);
			expect(result.alus[0].name).toBe("ALU 1");
			expect(result.alus[0].isComplete).toBe(true);
			expect(result.alus[0].isStarted).toBe(true);
			expect(result.alus[1].name).toBe("ALU 2");
			expect(result.alus[1].isComplete).toBe(false);
			expect(result.alus[1].isStarted).toBe(true);
		});

		it("should return title info", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
			const user = await createTestUser();
			const title = await createTestTitle({ name: "Test Title" });
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = zonesRouter.createCaller(ctx);

			const result = await caller.detail({
				titleSlug: title.slug,
				zoneSlug: zone.slug,
			});

			expect(result.title.id).toBe(title.id);
			expect(result.title.name).toBe("Test Title");
			expect(result.title.slug).toBe(title.slug);
		});

		it("should mark ALUs as not started when no session exists", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
			const user = await createTestUser();
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id);
			await createTestAlu(zone.id, { num: 1 });

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = zonesRouter.createCaller(ctx);

			const result = await caller.detail({
				titleSlug: title.slug,
				zoneSlug: zone.slug,
			});

			expect(result.alus[0].isStarted).toBe(false);
			expect(result.alus[0].isComplete).toBe(false);
		});

		it("should order ALUs by num", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
			const user = await createTestUser();
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id);

			// Create ALUs out of order
			await createTestAlu(zone.id, { num: 3, name: "ALU 3" });
			await createTestAlu(zone.id, { num: 1, name: "ALU 1" });
			await createTestAlu(zone.id, { num: 2, name: "ALU 2" });

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = zonesRouter.createCaller(ctx);

			const result = await caller.detail({
				titleSlug: title.slug,
				zoneSlug: zone.slug,
			});

			expect(result.alus[0].name).toBe("ALU 1");
			expect(result.alus[1].name).toBe("ALU 2");
			expect(result.alus[2].name).toBe("ALU 3");
		});

		it("should throw NOT_FOUND for invalid zone", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
			const user = await createTestUser();
			const title = await createTestTitle();

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = zonesRouter.createCaller(ctx);

			await expect(
				caller.detail({
					titleSlug: title.slug,
					zoneSlug: "non-existent",
				}),
			).rejects.toThrow("Zone not found");
		});

		it("should return empty ALUs array for zone with no ALUs", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
			const user = await createTestUser();
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = zonesRouter.createCaller(ctx);

			const result = await caller.detail({
				titleSlug: title.slug,
				zoneSlug: zone.slug,
			});

			expect(result.alus).toHaveLength(0);
		});
	});

	describe("nextZone", () => {
		it("should return next zone in sequence", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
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
			await createTestZone(title.id, { num: 3, name: "Zone 3" });

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = zonesRouter.createCaller(ctx);

			const result = await caller.nextZone({
				titleSlug: title.slug,
				currentZoneSlug: zone1.slug,
			});

			expect(result).not.toBeNull();
			expect(result?.name).toBe("Zone 2");
			expect(result?.slug).toBe(zone2.slug);
			expect(result?.num).toBe(2);
		});

		it("should return null if no next zone exists", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
			const user = await createTestUser();
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id, { num: 1 });

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = zonesRouter.createCaller(ctx);

			const result = await caller.nextZone({
				titleSlug: title.slug,
				currentZoneSlug: zone.slug,
			});

			expect(result).toBeNull();
		});

		it("should return null for invalid slugs", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
			const user = await createTestUser();

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = zonesRouter.createCaller(ctx);

			const result = await caller.nextZone({
				titleSlug: "non-existent",
				currentZoneSlug: "non-existent",
			});

			expect(result).toBeNull();
		});

		it("should skip zones correctly when there are gaps in num", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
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
			// Skip num 2
			const zone3 = await createTestZone(title.id, {
				num: 3,
				name: "Zone 3",
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = zonesRouter.createCaller(ctx);

			const result = await caller.nextZone({
				titleSlug: title.slug,
				currentZoneSlug: zone1.slug,
			});

			expect(result?.name).toBe("Zone 3");
			expect(result?.num).toBe(3);
		});
	});

	describe("zone access control", () => {
		it("should mark zone 1 as not locked", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
			const user = await createTestUser();
			const title = await createTestTitle({ price: 2999 });
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			await createTestZone(title.id, { num: 1, name: "Zone 1" });
			await createTestZone(title.id, { num: 2, name: "Zone 2" });

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = zonesRouter.createCaller(ctx);

			const result = await caller.byTitle({ titleSlug: title.slug });

			expect(result.zones[0].isLocked).toBe(false);
			expect(result.hasTitleAccess).toBe(false);
		});

		it("should mark zones 2+ as locked without purchase", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
			const user = await createTestUser();
			const title = await createTestTitle({ price: 2999 });
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			await createTestZone(title.id, { num: 1, name: "Zone 1" });
			await createTestZone(title.id, { num: 2, name: "Zone 2" });
			await createTestZone(title.id, { num: 3, name: "Zone 3" });

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = zonesRouter.createCaller(ctx);

			const result = await caller.byTitle({ titleSlug: title.slug });

			expect(result.zones[0].isLocked).toBe(false); // Zone 1 is free
			expect(result.zones[1].isLocked).toBe(true); // Zone 2 is locked
			expect(result.zones[2].isLocked).toBe(true); // Zone 3 is locked
			expect(result.hasTitleAccess).toBe(false);
		});

		it("should unlock zones 2+ with completed purchase", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
			const user = await createTestUser();
			const title = await createTestTitle({ price: 2999 });
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			await createTestZone(title.id, { num: 1, name: "Zone 1" });
			await createTestZone(title.id, { num: 2, name: "Zone 2" });

			// Create a completed purchase
			await createTestTitlePurchase(user.id, title.id, { status: "complete" });

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = zonesRouter.createCaller(ctx);

			const result = await caller.byTitle({ titleSlug: title.slug });

			expect(result.zones[0].isLocked).toBe(false);
			expect(result.zones[1].isLocked).toBe(false); // Unlocked with purchase
			expect(result.hasTitleAccess).toBe(true);
		});

		it("should not unlock zones with pending purchase", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
			const user = await createTestUser();
			const title = await createTestTitle({ price: 2999 });
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			await createTestZone(title.id, { num: 1, name: "Zone 1" });
			await createTestZone(title.id, { num: 2, name: "Zone 2" });

			// Create a pending purchase (not completed)
			await createTestTitlePurchase(user.id, title.id, { status: "pending" });

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = zonesRouter.createCaller(ctx);

			const result = await caller.byTitle({ titleSlug: title.slug });

			expect(result.zones[1].isLocked).toBe(true); // Still locked
			expect(result.hasTitleAccess).toBe(false);
		});

		it("should allow admin users to access all zones", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
			const admin = await createTestUser({ role: "admin" });
			const title = await createTestTitle({ price: 2999 });
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			await createTestZone(title.id, { num: 1, name: "Zone 1" });
			await createTestZone(title.id, { num: 2, name: "Zone 2" });

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(admin);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, admin),
			);

			const ctx = { session: { userId: admin.id, role: "admin" } };
			const caller = zonesRouter.createCaller(ctx);

			const result = await caller.byTitle({ titleSlug: title.slug });

			expect(result.zones[0].isLocked).toBe(false);
			expect(result.zones[1].isLocked).toBe(false); // Admin has access
			expect(result.hasTitleAccess).toBe(true);
		});

		it("should throw FORBIDDEN for locked zone detail", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
			const user = await createTestUser();
			const title = await createTestTitle({ price: 2999 });
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			await createTestZone(title.id, { num: 1, name: "Zone 1" });
			const zone2 = await createTestZone(title.id, { num: 2, name: "Zone 2" });

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = zonesRouter.createCaller(ctx);

			await expect(
				caller.detail({ titleSlug: title.slug, zoneSlug: zone2.slug }),
			).rejects.toThrow("Purchase required to access this zone");
		});

		it("should allow access to zone 1 detail without purchase", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
			const user = await createTestUser();
			const title = await createTestTitle({ price: 2999 });
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone1 = await createTestZone(title.id, { num: 1, name: "Zone 1" });

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = zonesRouter.createCaller(ctx);

			const result = await caller.detail({
				titleSlug: title.slug,
				zoneSlug: zone1.slug,
			});

			expect(result.zone.name).toBe("Zone 1");
		});

		it("should allow access to zone 2+ detail with purchase", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
			const user = await createTestUser();
			const title = await createTestTitle({ price: 2999 });
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			await createTestZone(title.id, { num: 1, name: "Zone 1" });
			const zone2 = await createTestZone(title.id, { num: 2, name: "Zone 2" });

			// Create a completed purchase
			await createTestTitlePurchase(user.id, title.id, { status: "complete" });

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = zonesRouter.createCaller(ctx);

			const result = await caller.detail({
				titleSlug: title.slug,
				zoneSlug: zone2.slug,
			});

			expect(result.zone.name).toBe("Zone 2");
		});

		it("should include title price and currency in byTitle response", async () => {
			const { zonesRouter } = await import("../../../src/trpc/zones");
			const user = await createTestUser();
			const title = await createTestTitle({ price: 4999, currency: "USD" });
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			await createTestZone(title.id, { num: 1 });

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, user),
			);

			const ctx = { session: { userId: user.id } };
			const caller = zonesRouter.createCaller(ctx);

			const result = await caller.byTitle({ titleSlug: title.slug });

			expect(result.title.price).toBe(4999);
			expect(result.title.currency).toBe("USD");
		});
	});
});
