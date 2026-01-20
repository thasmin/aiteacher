import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { analyticsRouter } from "../../../src/trpc/analytics";
import {
	createTestAnalyticsEvent,
	createTestSession,
	createTestUser,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { mockSession } from "./utils";

describe("Analytics tRPC Router", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("getEvents query", () => {
		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = analyticsRouter.createCaller({});

			await expect(caller.getEvents({})).rejects.toThrow(
				/Admin access required/,
			);
		});

		it("should return all events for admin", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user1 = await createTestUser({ role: "student" });
			const user2 = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			const type1 = `lesson_viewed_${Date.now()}_1`;
			const type2 = `quiz_completed_${Date.now()}_1`;

			await createTestAnalyticsEvent(user1.id, { eventType: type1 });
			await createTestAnalyticsEvent(user2.id, { eventType: type2 });

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getEvents({});

			const hasType1 = result.some((e) => e.eventType === type1);
			const hasType2 = result.some((e) => e.eventType === type2);

			expect(hasType1).toBe(true);
			expect(hasType2).toBe(true);
		});

		it("should filter events by userId", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user1 = await createTestUser({ role: "student" });
			const user2 = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			await createTestAnalyticsEvent(user1.id, { eventType: "lesson_viewed" });
			await createTestAnalyticsEvent(user2.id, { eventType: "quiz_completed" });

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getEvents({ userId: user1.id });

			expect(result).toHaveLength(1);
			expect(result[0]).toEqual(
				expect.objectContaining({
					userId: user1.id,
					eventType: "lesson_viewed",
				}),
			);
		});

		it("should filter events by eventType", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			const uniqueTypeViewed = `lesson_viewed_${Date.now()}_${Math.random()}`;
			const uniqueTypeCompleted = `quiz_completed_${Date.now()}_${Math.random()}`;

			await createTestAnalyticsEvent(user.id, { eventType: uniqueTypeViewed });
			await createTestAnalyticsEvent(user.id, { eventType: uniqueTypeViewed });
			await createTestAnalyticsEvent(user.id, {
				eventType: uniqueTypeCompleted,
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getEvents({ eventType: uniqueTypeViewed });

			expect(result).toHaveLength(2);
			expect(result.every((e) => e.eventType === uniqueTypeViewed)).toBe(true);
		});

		it("should apply limit to results", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			for (let i = 0; i < 10; i++) {
				await createTestAnalyticsEvent(user.id, { eventType: "test_event" });
			}

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getEvents({ limit: 5 });

			expect(result).toHaveLength(5);
		});

		it("should respect default limit of 50", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			for (let i = 0; i < 30; i++) {
				await createTestAnalyticsEvent(user.id, {
					eventType: "test_event_limit",
				});
			}

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getEvents({ userId: user.id });

			expect(result.length).toBeLessThanOrEqual(50);
			expect(result).toHaveLength(30);
		});

		it("should apply offset to results", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			for (let i = 0; i < 5; i++) {
				await createTestAnalyticsEvent(user.id, { eventType: "event" });
			}

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const resultsPage1 = await caller.getEvents({ offset: 0, limit: 2 });
			const resultsPage2 = await caller.getEvents({ offset: 2, limit: 2 });

			expect(resultsPage1).toHaveLength(2);
			expect(resultsPage2).toHaveLength(2);
		});

		it("should order events by createdAt descending", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			const now = new Date();
			await createTestAnalyticsEvent(user.id, {
				eventType: "event1",
				createdAt: new Date(now.getTime() - 2000),
			});
			await createTestAnalyticsEvent(user.id, {
				eventType: "event2",
				createdAt: new Date(now.getTime() - 1000),
			});
			await createTestAnalyticsEvent(user.id, {
				eventType: "event3",
				createdAt: new Date(now.getTime()),
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getEvents({ userId: user.id });

			// Most recent should be first
			expect(result[0].eventType).toBe("event3");
			expect(result[1].eventType).toBe("event2");
			expect(result[2].eventType).toBe("event1");
		});

		it("should include user information in results", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user = await createTestUser({
				name: "Test Student Analytics",
			});
			const session = await createTestSession(admin);

			await createTestAnalyticsEvent(user.id, { eventType: "lesson_viewed" });

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getEvents({ userId: user.id });

			expect(result[0]).toEqual(
				expect.objectContaining({
					userId: user.id,
					userName: "Test Student Analytics",
					userEmail: user.email,
				}),
			);
		});

		it("should include all required event fields", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			await createTestAnalyticsEvent(user.id, {
				eventType: "test_event",
				metadata: { loId: 1 },
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getEvents({});

			expect(result[0]).toHaveProperty("id");
			expect(result[0]).toHaveProperty("eventType");
			expect(result[0]).toHaveProperty("userId");
			expect(result[0]).toHaveProperty("createdAt");
			expect(result[0]).toHaveProperty("metadata");
			expect(result[0]).toHaveProperty("processed");
		});

		it("should combine userId and eventType filters", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user1 = await createTestUser({ role: "student" });
			const user2 = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			await createTestAnalyticsEvent(user1.id, { eventType: "lesson_viewed" });
			await createTestAnalyticsEvent(user1.id, { eventType: "quiz_completed" });
			await createTestAnalyticsEvent(user2.id, { eventType: "lesson_viewed" });

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getEvents({
				userId: user1.id,
				eventType: "lesson_viewed",
			});

			expect(result).toHaveLength(1);
			expect(result[0]).toEqual(
				expect.objectContaining({
					userId: user1.id,
					eventType: "lesson_viewed",
				}),
			);
		});
	});

	describe("getEventStats query", () => {
		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = analyticsRouter.createCaller({});

			await expect(caller.getEventStats()).rejects.toThrow(
				/Admin access required/,
			);
		});

		it("should return event statistics grouped by eventType", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user1 = await createTestUser({ role: "student" });
			const user2 = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			const uniqueType1 = `lesson_viewed_${Date.now()}_1`;
			const uniqueType2 = `quiz_completed_${Date.now()}_1`;

			await createTestAnalyticsEvent(user1.id, { eventType: uniqueType1 });
			await createTestAnalyticsEvent(user2.id, { eventType: uniqueType1 });
			await createTestAnalyticsEvent(user1.id, { eventType: uniqueType2 });

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getEventStats();

			const lessonStats = result.find((s) => s.eventType === uniqueType1);
			expect(lessonStats).toBeDefined();
			expect(Number(lessonStats?.count)).toBe(2);

			const quizStats = result.find((s) => s.eventType === uniqueType2);
			expect(quizStats).toBeDefined();
			expect(Number(quizStats?.count)).toBe(1);
		});

		it("should order stats by count descending", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			const uniqueA = `event_a_${Date.now()}_${Math.random()}`;
			const uniqueB = `event_b_${Date.now()}_${Math.random()}`;
			const uniqueC = `event_c_${Date.now()}_${Math.random()}`;

			for (let i = 0; i < 5; i++) {
				await createTestAnalyticsEvent(user.id, { eventType: uniqueA });
			}
			for (let i = 0; i < 3; i++) {
				await createTestAnalyticsEvent(user.id, { eventType: uniqueB });
			}
			for (let i = 0; i < 8; i++) {
				await createTestAnalyticsEvent(user.id, { eventType: uniqueC });
			}

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getEventStats();

			const filteredResults = result.filter(
				(r) =>
					r.eventType === uniqueA ||
					r.eventType === uniqueB ||
					r.eventType === uniqueC,
			);
			expect(filteredResults[0].eventType).toBe(uniqueC);
			expect(Number(filteredResults[0].count)).toBe(8);
			expect(filteredResults[1].eventType).toBe(uniqueA);
			expect(Number(filteredResults[1].count)).toBe(5);
			expect(filteredResults[2].eventType).toBe(uniqueB);
			expect(Number(filteredResults[2].count)).toBe(3);
		});

		it("should include lastOccurrence timestamp", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			const uniqueType = `test_event_${Date.now()}`;
			const now = new Date();
			await createTestAnalyticsEvent(user.id, {
				eventType: uniqueType,
				createdAt: new Date(now.getTime() - 1000),
			});
			await createTestAnalyticsEvent(user.id, {
				eventType: uniqueType,
				createdAt: now,
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getEventStats();

			const stats = result.find((s) => s.eventType === uniqueType);
			expect(stats).toBeDefined();
			expect(stats).toHaveProperty("lastOccurrence");
			expect(stats).toHaveProperty("count");
			expect(stats).toHaveProperty("eventType");
		});

		it("should return empty array for non-existent event type", async () => {
			const admin = await createTestUser({ role: "admin" });
			await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			const uniqueType = `unique_event_type_${Date.now()}_that_does_not_exist`;

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getEventStats();

			const stats = result.find((s) => s.eventType === uniqueType);
			expect(stats).toBeUndefined();
		});

		it("should count all events of the same type across all users", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user1 = await createTestUser({ role: "student" });
			const user2 = await createTestUser({ role: "student" });
			const user3 = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			const uniqueType = `shared_event_${Date.now()}`;

			for (let i = 0; i < 3; i++) {
				await createTestAnalyticsEvent(user1.id, { eventType: uniqueType });
				await createTestAnalyticsEvent(user2.id, { eventType: uniqueType });
				await createTestAnalyticsEvent(user3.id, { eventType: uniqueType });
			}

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getEventStats();

			const stats = result.find((s) => s.eventType === uniqueType);
			expect(stats).toBeDefined();
			expect(Number(stats?.count)).toBe(9);
		});
	});

	describe("getEventCountsByType query", () => {
		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = analyticsRouter.createCaller({});

			await expect(caller.getEventCountsByType({})).rejects.toThrow(
				/Admin access required/,
			);
		});

		it("should return event counts grouped by type", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			const uniqueType1 = `event_type_1_${Date.now()}`;
			const uniqueType2 = `event_type_2_${Date.now()}`;

			await createTestAnalyticsEvent(user.id, { eventType: uniqueType1 });
			await createTestAnalyticsEvent(user.id, { eventType: uniqueType1 });
			await createTestAnalyticsEvent(user.id, { eventType: uniqueType2 });

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getEventCountsByType({});

			const type1Stats = result.find((r) => r.eventType === uniqueType1);
			const type2Stats = result.find((r) => r.eventType === uniqueType2);

			expect(Number(type1Stats?.count)).toBe(2);
			expect(Number(type2Stats?.count)).toBe(1);
		});

		it("should filter by date range", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			const uniqueType = `date_filter_test_${Date.now()}`;
			const now = new Date();
			const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
			const fourDaysAgo = new Date(now.getTime() - 4 * 24 * 60 * 60 * 1000);

			await createTestAnalyticsEvent(user.id, {
				eventType: uniqueType,
				createdAt: fourDaysAgo,
			});
			await createTestAnalyticsEvent(user.id, {
				eventType: uniqueType,
				createdAt: twoDaysAgo,
			});
			await createTestAnalyticsEvent(user.id, {
				eventType: uniqueType,
				createdAt: now,
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
			const result = await caller.getEventCountsByType({
				startDate: threeDaysAgo,
			});

			const stats = result.find((r) => r.eventType === uniqueType);
			expect(Number(stats?.count)).toBe(2);
		});
	});

	describe("getActiveUserCounts query", () => {
		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = analyticsRouter.createCaller({});

			await expect(caller.getActiveUserCounts()).rejects.toThrow(
				/Admin access required/,
			);
		});

		it("should return DAU, WAU, MAU counts", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user1 = await createTestUser({ role: "student" });
			const user2 = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			await createTestAnalyticsEvent(user1.id, { eventType: "test_event" });
			await createTestAnalyticsEvent(user2.id, { eventType: "test_event" });

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getActiveUserCounts();

			expect(result).toHaveProperty("dau");
			expect(result).toHaveProperty("wau");
			expect(result).toHaveProperty("mau");
			expect(result).toHaveProperty("totalUsers");
			expect(result.dau).toBeGreaterThanOrEqual(2);
			expect(result.wau).toBeGreaterThanOrEqual(2);
			expect(result.mau).toBeGreaterThanOrEqual(2);
		});
	});

	describe("getFunnelMetrics query", () => {
		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = analyticsRouter.createCaller({});

			await expect(caller.getFunnelMetrics()).rejects.toThrow(
				/Admin access required/,
			);
		});

		it("should return funnel stages with counts", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getFunnelMetrics();

			expect(result).toHaveLength(4);
			expect(result[0].stage).toBe("Registered");
			expect(result[1].stage).toBe("Started Title");
			expect(result[2].stage).toBe("Completed Lesson");
			expect(result[3].stage).toBe("Completed Title");
			result.forEach((stage) => {
				expect(stage).toHaveProperty("count");
				expect(typeof stage.count).toBe("number");
			});
		});
	});

	describe("getRecentActivity query", () => {
		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = analyticsRouter.createCaller({});

			await expect(caller.getRecentActivity({ limit: 10 })).rejects.toThrow(
				/Admin access required/,
			);
		});

		it("should return recent events with user info", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user = await createTestUser({
				name: "Recent Activity User",
				role: "student",
			});
			const session = await createTestSession(admin);

			await createTestAnalyticsEvent(user.id, { eventType: "test_recent" });

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getRecentActivity({ limit: 10 });

			expect(result.length).toBeGreaterThan(0);
			const event = result.find((e) => e.eventType === "test_recent");
			expect(event).toBeDefined();
			expect(event?.userName).toBe("Recent Activity User");
		});

		it("should respect limit parameter", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			for (let i = 0; i < 10; i++) {
				await createTestAnalyticsEvent(user.id, { eventType: "limit_test" });
			}

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getRecentActivity({ limit: 5 });

			expect(result.length).toBeLessThanOrEqual(5);
		});
	});

	describe("getTopUsersByEngagement query", () => {
		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = analyticsRouter.createCaller({});

			await expect(
				caller.getTopUsersByEngagement({ limit: 10 }),
			).rejects.toThrow(/Admin access required/);
		});

		it("should return users sorted by event count", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user1 = await createTestUser({ name: "High Engagement" });
			const user2 = await createTestUser({ name: "Low Engagement" });
			const session = await createTestSession(admin);

			for (let i = 0; i < 5; i++) {
				await createTestAnalyticsEvent(user1.id, { eventType: "engagement" });
			}
			await createTestAnalyticsEvent(user2.id, { eventType: "engagement" });

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getTopUsersByEngagement({ limit: 10 });

			expect(result.length).toBeGreaterThan(0);
			const user1Result = result.find((u) => u.userId === user1.id);
			const user2Result = result.find((u) => u.userId === user2.id);

			if (user1Result && user2Result) {
				expect(user1Result.eventCount).toBeGreaterThan(user2Result.eventCount);
			}
		});
	});

	describe("getDailyActiveUsers query", () => {
		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = analyticsRouter.createCaller({});

			await expect(caller.getDailyActiveUsers({ days: 7 })).rejects.toThrow(
				/Admin access required/,
			);
		});

		it("should return daily user counts", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			await createTestAnalyticsEvent(user.id, { eventType: "daily_test" });

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getDailyActiveUsers({ days: 7 });

			expect(result.length).toBeGreaterThan(0);
			result.forEach((day) => {
				expect(day).toHaveProperty("date");
				expect(day).toHaveProperty("count");
				expect(typeof day.count).toBe("number");
			});
		});
	});

	describe("getUserLearningStats query", () => {
		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = analyticsRouter.createCaller({});

			await expect(
				caller.getUserLearningStats({ userId: user.id }),
			).rejects.toThrow(/Admin access required/);
		});

		it("should return learning statistics for a user", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			await createTestAnalyticsEvent(user.id, { eventType: "title_started" });
			await createTestAnalyticsEvent(user.id, { eventType: "lesson_completed" });

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getUserLearningStats({ userId: user.id });

			expect(result).toHaveProperty("titlesStarted");
			expect(result).toHaveProperty("titlesCompleted");
			expect(result).toHaveProperty("lessonsCompleted");
			expect(result).toHaveProperty("chaptersCompleted");
			expect(result).toHaveProperty("totalEvents");
			expect(result.titlesStarted).toBe(1);
			expect(result.lessonsCompleted).toBe(1);
		});
	});

	describe("getUserStudyPatterns query", () => {
		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = analyticsRouter.createCaller({});

			await expect(
				caller.getUserStudyPatterns({ userId: user.id }),
			).rejects.toThrow(/Admin access required/);
		});

		it("should return study pattern statistics", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			await createTestAnalyticsEvent(user.id, { eventType: "study_pattern" });

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getUserStudyPatterns({ userId: user.id });

			expect(result).toHaveProperty("dailyActivity");
			expect(result).toHaveProperty("sessionsPerWeek");
			expect(result).toHaveProperty("totalActiveDays");
			expect(result).toHaveProperty("averageEventsPerDay");
			expect(Array.isArray(result.dailyActivity)).toBe(true);
		});
	});

	describe("getUserDropoutAnalysis query", () => {
		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = analyticsRouter.createCaller({});

			await expect(
				caller.getUserDropoutAnalysis({ userId: user.id }),
			).rejects.toThrow(/Admin access required/);
		});

		it("should return dropout analysis", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getUserDropoutAnalysis({ userId: user.id });

			expect(result).toHaveProperty("lessonsStarted");
			expect(result).toHaveProperty("lessonsCompleted");
			expect(result).toHaveProperty("completionRate");
			expect(result).toHaveProperty("incompleteLessons");
		});

		it("should calculate completion rate correctly", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			await createTestAnalyticsEvent(user.id, {
				eventType: "lesson_started",
				metadata: { loId: 1 },
			});
			await createTestAnalyticsEvent(user.id, {
				eventType: "lesson_started",
				metadata: { loId: 2 },
			});
			await createTestAnalyticsEvent(user.id, {
				eventType: "lesson_completed",
				metadata: { loId: 1 },
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getUserDropoutAnalysis({ userId: user.id });

			expect(result.lessonsStarted).toBe(2);
			expect(result.lessonsCompleted).toBe(1);
			expect(result.completionRate).toBe(50);
		});
	});

	describe("getRecentlyActiveUsers query", () => {
		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = analyticsRouter.createCaller({});

			await expect(
				caller.getRecentlyActiveUsers({ limit: 10 }),
			).rejects.toThrow(/Admin access required/);
		});

		it("should return users sorted by last activity", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user1 = await createTestUser({ name: "First User" });
			const user2 = await createTestUser({ name: "Second User" });
			const session = await createTestSession(admin);

			const now = new Date();
			await createTestAnalyticsEvent(user1.id, {
				eventType: "test_event",
				createdAt: new Date(now.getTime() - 60000), // 1 min ago
			});
			await createTestAnalyticsEvent(user2.id, {
				eventType: "test_event",
				createdAt: now, // now
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getRecentlyActiveUsers({ limit: 10 });

			expect(result.length).toBeGreaterThanOrEqual(2);
			const user1Index = result.findIndex((u) => u.userId === user1.id);
			const user2Index = result.findIndex((u) => u.userId === user2.id);

			if (user1Index !== -1 && user2Index !== -1) {
				expect(user2Index).toBeLessThan(user1Index);
			}
		});

		it("should include eventCount and completedEvaluations", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user = await createTestUser({ name: "Event Count User" });
			const session = await createTestSession(admin);

			await createTestAnalyticsEvent(user.id, { eventType: "event1" });
			await createTestAnalyticsEvent(user.id, { eventType: "event2" });
			await createTestAnalyticsEvent(user.id, { eventType: "event3" });

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getRecentlyActiveUsers({ limit: 10 });

			const userResult = result.find((u) => u.userId === user.id);
			expect(userResult).toBeDefined();
			expect(userResult?.eventCount).toBe(3);
			expect(userResult).toHaveProperty("completedEvaluations");
			expect(typeof userResult?.completedEvaluations).toBe("number");
		});

		it("should respect limit parameter", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);

			for (let i = 0; i < 5; i++) {
				const user = await createTestUser({ name: `Limit Test User ${i}` });
				await createTestAnalyticsEvent(user.id, { eventType: "limit_test" });
			}

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getRecentlyActiveUsers({ limit: 3 });

			expect(result.length).toBeLessThanOrEqual(3);
		});
	});

	describe("getUserEvents query", () => {
		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = analyticsRouter.createCaller({});

			await expect(caller.getUserEvents({ userId: user.id })).rejects.toThrow(
				/Admin access required/,
			);
		});

		it("should return events for specific user", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user1 = await createTestUser({ role: "student" });
			const user2 = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			await createTestAnalyticsEvent(user1.id, { eventType: "lesson_viewed" });
			await createTestAnalyticsEvent(user1.id, { eventType: "quiz_completed" });
			await createTestAnalyticsEvent(user2.id, { eventType: "lesson_viewed" });

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getUserEvents({ userId: user1.id });

			expect(result).toHaveLength(2);
			expect(result.every((e) => e.userId === user1.id)).toBe(true);
		});

		it("should not return events from other users", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user1 = await createTestUser({ role: "student" });
			const user2 = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			await createTestAnalyticsEvent(user1.id, { eventType: "event1" });
			await createTestAnalyticsEvent(user1.id, { eventType: "event2" });
			await createTestAnalyticsEvent(user2.id, { eventType: "event3" });

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getUserEvents({ userId: user1.id });

			const eventTypes = result.map((e) => e.eventType);
			expect(eventTypes).not.toContain("event3");
			expect(eventTypes).toContain("event1");
			expect(eventTypes).toContain("event2");
		});

		it("should respect limit of 100", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			for (let i = 0; i < 150; i++) {
				await createTestAnalyticsEvent(user.id, { eventType: "event" });
			}

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getUserEvents({ userId: user.id });

			expect(result.length).toBeLessThanOrEqual(100);
		});

		it("should order events by createdAt descending", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			const now = new Date();
			await createTestAnalyticsEvent(user.id, {
				eventType: "event1",
				createdAt: new Date(now.getTime() - 2000),
			});
			await createTestAnalyticsEvent(user.id, {
				eventType: "event2",
				createdAt: new Date(now.getTime() - 1000),
			});
			await createTestAnalyticsEvent(user.id, {
				eventType: "event3",
				createdAt: now,
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getUserEvents({ userId: user.id });

			// Most recent should be first
			expect(result[0].eventType).toBe("event3");
			expect(result[1].eventType).toBe("event2");
			expect(result[2].eventType).toBe("event1");
		});

		it("should return empty array for user with no events", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getUserEvents({ userId: user.id });

			expect(result).toEqual([]);
		});

		it("should include all event fields", async () => {
			const admin = await createTestUser({ role: "admin" });
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			await createTestAnalyticsEvent(user.id, {
				eventType: "test_event",
				metadata: { loId: 1, action: "view" },
				processed: false,
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = analyticsRouter.createCaller({});
			const result = await caller.getUserEvents({ userId: user.id });

			expect(result[0]).toEqual(
				expect.objectContaining({
					id: expect.any(Number),
					userId: user.id,
					eventType: "test_event",
					metadata: { loId: 1, action: "view" },
					processed: false,
					createdAt: expect.any(Date),
				}),
			);
		});
	});
});
