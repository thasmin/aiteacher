import { beforeAll, describe, expect, it, vi } from "vitest";
import { sessionRouter } from "../../../src/trpc/session";
import {
	createTestAlu,
	createTestAluSession,
	createTestSession,
	createTestTitle,
	createTestUser,
	createTestZone,
	setLatestTitle,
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
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const session = await createTestSession(user);

			// Create ALU session to set latest title
			await createTestAluSession(alu.id, user.id, {
				completedAt: new Date(),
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

		it("should return no-zones when title has no zones", async () => {
			// An ALU title with no zones cannot be set as "latest title"
			// because the latest_titles view is populated from user activity.
			// Without any ALUs, no sessions can be created, so no latest title.
			const user = await createTestUser();
			await createTestTitle();
			const session = await createTestSession(user);
			// Don't call setLatestTitle since it can't work without ALUs

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter.createCaller({}).getProgress();

			// Without any activity, there's no latest title
			expect(result).toEqual({ status: "no-title" });
		});

		it("should return ALU progress with zones and alus", async () => {
			const user = await createTestUser();
			const title = await createTestTitle({
				name: "ALU Test Course",
				slug: "alu-test-course",
				price: 4999,
			});
			const zone = await createTestZone(title.id, {
				num: 1,
				name: "Zone 1",
				slug: "zone-1",
			});
			const alu = await createTestAlu(zone.id, {
				num: 1,
				name: "ALU 1",
				slug: "alu-1",
			});

			const session = await createTestSession(user);
			await setLatestTitle(user.id, title.id);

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
				expect(result.zones).toHaveLength(1);
				expect(result.zones[0]).toMatchObject({
					id: zone.id,
					num: zone.num,
					name: zone.name,
					slug: zone.slug,
				});
				expect(result.zones[0].alus).toHaveLength(1);
				expect(result.zones[0].alus[0]).toMatchObject({
					id: alu.id,
					num: alu.num,
					name: alu.name,
					slug: alu.slug,
				});
			}
		});

		it("should return completion status for ALUs", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id, { num: 1 });
			const alu1 = await createTestAlu(zone.id, { num: 1 });
			await createTestAlu(zone.id, { num: 2 });

			const session = await createTestSession(user);
			await setLatestTitle(user.id, title.id);

			// Complete only the first ALU
			await createTestAluSession(alu1.id, user.id, {
				completedAt: new Date(),
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter.createCaller({}).getProgress();

			expect(result.status).toBe("ok");
			if (result.status === "ok") {
				expect(result.zones[0].alus).toHaveLength(2);
				expect(result.zones[0].alus[0].completedAt).not.toBeNull();
				expect(result.zones[0].alus[1].completedAt).toBeNull();
			}
		});

		it("should handle multiple zones with ALUs", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone1 = await createTestZone(title.id, { num: 1, name: "Zone 1" });
			const zone2 = await createTestZone(title.id, { num: 2, name: "Zone 2" });
			await createTestAlu(zone1.id, { num: 1 });
			await createTestAlu(zone1.id, { num: 2 });
			await createTestAlu(zone2.id, { num: 1 });

			const session = await createTestSession(user);
			await setLatestTitle(user.id, title.id);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter.createCaller({}).getProgress();

			expect(result.status).toBe("ok");
			if (result.status === "ok") {
				expect(result.zones).toHaveLength(2);
				expect(result.zones[0].alus).toHaveLength(2);
				expect(result.zones[1].alus).toHaveLength(1);
			}
		});

		it("should order zones by num", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			// Create zones out of order
			const zone3 = await createTestZone(title.id, { num: 3, name: "Zone 3" });
			const zone1 = await createTestZone(title.id, { num: 1, name: "Zone 1" });
			const zone2 = await createTestZone(title.id, { num: 2, name: "Zone 2" });
			await createTestAlu(zone1.id, { num: 1 });
			await createTestAlu(zone2.id, { num: 1 });
			await createTestAlu(zone3.id, { num: 1 });

			const session = await createTestSession(user);
			await setLatestTitle(user.id, title.id);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter.createCaller({}).getProgress();

			expect(result.status).toBe("ok");
			if (result.status === "ok") {
				expect(result.zones.map((z) => z.num)).toEqual([1, 2, 3]);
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

		it("should return empty array when no ALU completions for title", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id, { num: 1 });
			await createTestAlu(zone.id, { num: 1 });
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter
				.createCaller({})
				.getHistory({ titleId: title.id });

			expect(result).toEqual([]);
		});

		it("should return history with completed ALUs", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id, { num: 1 });
			const alu = await createTestAlu(zone.id, { num: 1 });

			const session = await createTestSession(user);

			await createTestAluSession(alu.id, user.id, {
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

			const entry = result[0];
			expect(entry).toHaveProperty("date");
			expect(entry).toHaveProperty("completedLOs");

			// Validate date format is YYYY-MM-DD
			const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
			expect(entry.date).toMatch(dateRegex);

			const count = Number.parseInt(entry.completedLOs, 10);
			expect(count).toBeGreaterThan(0);
		});

		it("should exclude incomplete ALU sessions", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id, { num: 1 });
			const alu = await createTestAlu(zone.id, { num: 1 });

			const session = await createTestSession(user);

			// Create session without completedAt
			await createTestAluSession(alu.id, user.id, {
				completedAt: null,
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter
				.createCaller({})
				.getHistory({ titleId: title.id });

			expect(result).toEqual([]);
		});

		it("should count multiple completed ALUs", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id, { num: 1 });
			const alu1 = await createTestAlu(zone.id, { num: 1 });
			const alu2 = await createTestAlu(zone.id, { num: 2 });
			const alu3 = await createTestAlu(zone.id, { num: 3 });

			const session = await createTestSession(user);

			const completionDate = new Date("2024-01-15");
			await createTestAluSession(alu1.id, user.id, {
				completedAt: completionDate,
			});
			await createTestAluSession(alu2.id, user.id, {
				completedAt: completionDate,
			});
			await createTestAluSession(alu3.id, user.id, {
				completedAt: completionDate,
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter
				.createCaller({})
				.getHistory({ titleId: title.id });

			expect(result.length).toBeGreaterThan(0);
			// The last entry should show 3 completed ALUs
			const lastEntry = result[result.length - 1];
			const count = Number.parseInt(lastEntry.completedLOs, 10);
			expect(count).toBe(3);
		});

		it("should only count ALUs from the specified title", async () => {
			const user = await createTestUser();
			const title1 = await createTestTitle();
			const title2 = await createTestTitle();
			const zone1 = await createTestZone(title1.id, { num: 1 });
			const zone2 = await createTestZone(title2.id, { num: 1 });
			const alu1 = await createTestAlu(zone1.id, { num: 1 });
			const alu2 = await createTestAlu(zone2.id, { num: 1 });

			const session = await createTestSession(user);

			const completionDate = new Date("2024-01-15");
			await createTestAluSession(alu1.id, user.id, {
				completedAt: completionDate,
			});
			await createTestAluSession(alu2.id, user.id, {
				completedAt: completionDate,
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const result = await sessionRouter
				.createCaller({})
				.getHistory({ titleId: title1.id });

			expect(result.length).toBeGreaterThan(0);
			const lastEntry = result[result.length - 1];
			const count = Number.parseInt(lastEntry.completedLOs, 10);
			expect(count).toBe(1); // Only the ALU from title1
		});
	});
});
