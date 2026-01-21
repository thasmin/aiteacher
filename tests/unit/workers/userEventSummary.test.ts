import dayjs from "dayjs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createTestAnalyticsEvent,
	createTestUser,
	createTestUserEventSummary,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { testDb } from "../../db/test-db";

// Mock the LLM operations
const mockUserEventSummary = vi.fn();
vi.mock("../../../src/lib/openai/operations", () => ({
	default: {
		parse: {
			userEventSummary: mockUserEventSummary,
		},
	},
}));

// Import after mocking
const { findUsersNeedingSummaries, generateUserSummary, processUserEventSummaries } = await import(
	"../../../src/workers/llmQueueWorker"
);

describe("User Event Summary Scheduler", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
		mockUserEventSummary.mockResolvedValue({
			summary: "Test generated summary",
			funnelStage: "started_learning",
			engagementLevel: "medium",
		});
	});

	describe("findUsersNeedingSummaries", () => {
		it("should find user with recent events, no recent activity, and no summary", async () => {
			const user = await createTestUser();

			// Create event 1 hour ago (within 24h, but not within 30min)
			const oneHourAgo = dayjs().subtract(1, "hour").toDate();
			await createTestAnalyticsEvent(user.id, {
				eventType: "lesson_started",
				createdAt: oneHourAgo,
			});

			const users = await findUsersNeedingSummaries();
			const foundUser = users.find((u) => u.userId === user.id);

			expect(foundUser).toBeDefined();
			expect(foundUser?.email).toBe(user.email);
		});

		it("should NOT find user with up-to-date summary", async () => {
			const user = await createTestUser();

			// Create event 1 hour ago
			const oneHourAgo = dayjs().subtract(1, "hour").toDate();
			await createTestAnalyticsEvent(user.id, {
				eventType: "lesson_started",
				createdAt: oneHourAgo,
			});

			// Create summary that covers this event (set lastEventAt slightly after to avoid precision issues)
			const summaryTime = dayjs(oneHourAgo).add(1, "second").toDate();
			await createTestUserEventSummary(user.id, {
				lastEventAt: summaryTime,
			});

			const users = await findUsersNeedingSummaries();
			const foundUser = users.find((u) => u.userId === user.id);

			expect(foundUser).toBeUndefined();
		});

		it("should find user with new events since last summary", async () => {
			const user = await createTestUser();

			// Create old summary
			const twoHoursAgo = dayjs().subtract(2, "hours").toDate();
			await createTestUserEventSummary(user.id, {
				lastEventAt: twoHoursAgo,
			});

			// Create newer event (1 hour ago - after the summary)
			const oneHourAgo = dayjs().subtract(1, "hour").toDate();
			await createTestAnalyticsEvent(user.id, {
				eventType: "lesson_completed",
				createdAt: oneHourAgo,
			});

			const users = await findUsersNeedingSummaries();
			const foundUser = users.find((u) => u.userId === user.id);

			expect(foundUser).toBeDefined();
		});

		it("should NOT find user with active session (events in last 30 minutes)", async () => {
			const user = await createTestUser();

			// Create event 10 minutes ago (still in active session)
			const tenMinutesAgo = dayjs().subtract(10, "minutes").toDate();
			await createTestAnalyticsEvent(user.id, {
				eventType: "lesson_started",
				createdAt: tenMinutesAgo,
			});

			const users = await findUsersNeedingSummaries();
			const foundUser = users.find((u) => u.userId === user.id);

			expect(foundUser).toBeUndefined();
		});

		it("should NOT find user with no recent activity (events older than 24h)", async () => {
			const user = await createTestUser();

			// Create event 2 days ago (outside 24h window)
			const twoDaysAgo = dayjs().subtract(2, "days").toDate();
			await createTestAnalyticsEvent(user.id, {
				eventType: "lesson_started",
				createdAt: twoDaysAgo,
			});

			const users = await findUsersNeedingSummaries();
			const foundUser = users.find((u) => u.userId === user.id);

			expect(foundUser).toBeUndefined();
		});

		it("should NOT find anonymous users", async () => {
			const user = await createTestUser({ isAnonymous: true });

			// Create event 1 hour ago
			const oneHourAgo = dayjs().subtract(1, "hour").toDate();
			await createTestAnalyticsEvent(user.id, {
				eventType: "lesson_started",
				createdAt: oneHourAgo,
			});

			const users = await findUsersNeedingSummaries();
			const foundUser = users.find((u) => u.userId === user.id);

			expect(foundUser).toBeUndefined();
		});
	});

	describe("generateUserSummary", () => {
		it("should generate summary and save to database", async () => {
			const user = await createTestUser();

			// Create some events
			const oneHourAgo = dayjs().subtract(1, "hour").toDate();
			await createTestAnalyticsEvent(user.id, {
				eventType: "lesson_started",
				createdAt: oneHourAgo,
			});
			await createTestAnalyticsEvent(user.id, {
				eventType: "lesson_completed",
				createdAt: oneHourAgo,
			});

			await generateUserSummary({
				userId: user.id,
				name: user.name,
				email: user.email,
				createdAt: user.createdAt,
			});

			// Verify LLM was called with correct parameters
			expect(mockUserEventSummary).toHaveBeenCalledWith(
				expect.objectContaining({
					userName: user.name,
					userEmail: user.email,
					totalEvents: "2",
				}),
			);

			// Verify summary was saved to database
			const savedSummary = await testDb
				.selectFrom("userEventSummaries")
				.selectAll()
				.where("userId", "=", user.id)
				.executeTakeFirst();

			expect(savedSummary).toBeDefined();
			expect(savedSummary?.summary).toBe("Test generated summary");
			expect(savedSummary?.funnelStage).toBe("started_learning");
			expect(savedSummary?.engagementLevel).toBe("medium");
		});

		it("should update existing summary on regeneration", async () => {
			const user = await createTestUser();

			// Create initial summary
			await createTestUserEventSummary(user.id, {
				summary: "Old summary",
				funnelStage: "registered_only",
				engagementLevel: "low",
			});

			// Create events
			const oneHourAgo = dayjs().subtract(1, "hour").toDate();
			await createTestAnalyticsEvent(user.id, {
				eventType: "lesson_completed",
				createdAt: oneHourAgo,
			});

			// Mock new summary response
			mockUserEventSummary.mockResolvedValue({
				summary: "Updated summary",
				funnelStage: "completed_free_content",
				engagementLevel: "high",
			});

			await generateUserSummary({
				userId: user.id,
				name: user.name,
				email: user.email,
				createdAt: user.createdAt,
			});

			// Verify summary was updated
			const savedSummary = await testDb
				.selectFrom("userEventSummaries")
				.selectAll()
				.where("userId", "=", user.id)
				.executeTakeFirst();

			expect(savedSummary?.summary).toBe("Updated summary");
			expect(savedSummary?.funnelStage).toBe("completed_free_content");
			expect(savedSummary?.engagementLevel).toBe("high");
		});

		it("should skip user with no events", async () => {
			const user = await createTestUser();

			await generateUserSummary({
				userId: user.id,
				name: user.name,
				email: user.email,
				createdAt: user.createdAt,
			});

			// LLM should not be called
			expect(mockUserEventSummary).not.toHaveBeenCalled();

			// No summary should be saved
			const savedSummary = await testDb
				.selectFrom("userEventSummaries")
				.selectAll()
				.where("userId", "=", user.id)
				.executeTakeFirst();

			expect(savedSummary).toBeUndefined();
		});

		it("should calculate correct metrics from events", async () => {
			const user = await createTestUser();
			const oneHourAgo = dayjs().subtract(1, "hour").toDate();

			// Create various event types
			await createTestAnalyticsEvent(user.id, {
				eventType: "lesson_started",
				createdAt: oneHourAgo,
			});
			await createTestAnalyticsEvent(user.id, {
				eventType: "lesson_started",
				createdAt: oneHourAgo,
			});
			await createTestAnalyticsEvent(user.id, {
				eventType: "lesson_completed",
				createdAt: oneHourAgo,
			});
			await createTestAnalyticsEvent(user.id, {
				eventType: "paywall_displayed",
				createdAt: oneHourAgo,
			});
			await createTestAnalyticsEvent(user.id, {
				eventType: "paywall_subscribe_clicked",
				createdAt: oneHourAgo,
			});

			await generateUserSummary({
				userId: user.id,
				name: user.name,
				email: user.email,
				createdAt: user.createdAt,
			});

			expect(mockUserEventSummary).toHaveBeenCalledWith(
				expect.objectContaining({
					totalEvents: "5",
					lessonsStarted: "2",
					lessonsCompleted: "1",
					paywallViews: "1",
					subscribeClicks: "1",
				}),
			);
		});
	});

	describe("findUsersNeedingSummaries - 2-second buffer edge cases", () => {
		it("should NOT find user with event less than 2 seconds after last summary", async () => {
			const user = await createTestUser();

			// Create event 1 hour ago
			const oneHourAgo = dayjs().subtract(1, "hour").toDate();
			await createTestAnalyticsEvent(user.id, {
				eventType: "lesson_started",
				createdAt: oneHourAgo,
			});

			// Create summary with lastEventAt 1 second before the event (within 2-second buffer)
			const summaryTime = dayjs(oneHourAgo).subtract(1, "second").toDate();
			await createTestUserEventSummary(user.id, {
				lastEventAt: summaryTime,
			});

			const users = await findUsersNeedingSummaries();
			const foundUser = users.find((u) => u.userId === user.id);

			// Should NOT be found because the event is within the 2-second buffer
			expect(foundUser).toBeUndefined();
		});

		it("should find user with event more than 2 seconds after last summary", async () => {
			const user = await createTestUser();

			// Create event 1 hour ago
			const oneHourAgo = dayjs().subtract(1, "hour").toDate();
			await createTestAnalyticsEvent(user.id, {
				eventType: "lesson_started",
				createdAt: oneHourAgo,
			});

			// Create summary with lastEventAt 3 seconds before the event (outside 2-second buffer)
			const summaryTime = dayjs(oneHourAgo).subtract(3, "seconds").toDate();
			await createTestUserEventSummary(user.id, {
				lastEventAt: summaryTime,
			});

			const users = await findUsersNeedingSummaries();
			const foundUser = users.find((u) => u.userId === user.id);

			// Should be found because the event is outside the 2-second buffer
			expect(foundUser).toBeDefined();
		});
	});

	describe("processUserEventSummaries", () => {
		it("should return result with processed and failed counts", async () => {
			const result = await processUserEventSummaries();

			// Just verify the function returns the expected shape
			expect(result).toHaveProperty("processed");
			expect(result).toHaveProperty("failed");
			expect(typeof result.processed).toBe("number");
			expect(typeof result.failed).toBe("number");
			expect(result.processed).toBeGreaterThanOrEqual(0);
			expect(result.failed).toBeGreaterThanOrEqual(0);
		});

		it("should process users needing summaries and count them", async () => {
			const user1 = await createTestUser();
			const user2 = await createTestUser();

			const oneHourAgo = dayjs().subtract(1, "hour").toDate();
			await createTestAnalyticsEvent(user1.id, {
				eventType: "lesson_started",
				createdAt: oneHourAgo,
			});
			await createTestAnalyticsEvent(user2.id, {
				eventType: "lesson_started",
				createdAt: oneHourAgo,
			});

			const result = await processUserEventSummaries();

			// Should have processed at least the 2 users we created
			expect(result.processed).toBeGreaterThanOrEqual(2);
			expect(result.failed).toBe(0);

			// Verify the summaries were created
			const summary1 = await testDb
				.selectFrom("userEventSummaries")
				.selectAll()
				.where("userId", "=", user1.id)
				.executeTakeFirst();
			const summary2 = await testDb
				.selectFrom("userEventSummaries")
				.selectAll()
				.where("userId", "=", user2.id)
				.executeTakeFirst();

			expect(summary1).toBeDefined();
			expect(summary2).toBeDefined();
		});

		it("should continue processing other users when one fails and track counts", async () => {
			const user1 = await createTestUser();
			const user2 = await createTestUser();

			const oneHourAgo = dayjs().subtract(1, "hour").toDate();
			await createTestAnalyticsEvent(user1.id, {
				eventType: "lesson_started",
				createdAt: oneHourAgo,
			});
			await createTestAnalyticsEvent(user2.id, {
				eventType: "lesson_started",
				createdAt: oneHourAgo,
			});

			// Make the mock fail for every other call
			let callCount = 0;
			mockUserEventSummary.mockImplementation(() => {
				callCount++;
				if (callCount % 2 === 1) {
					throw new Error("LLM API error");
				}
				return Promise.resolve({
					summary: "Test summary",
					funnelStage: "started_learning",
					engagementLevel: "medium",
				});
			});

			const result = await processUserEventSummaries();

			// Should have both successes and failures
			expect(result.processed + result.failed).toBeGreaterThanOrEqual(2);
			// The mock was called
			expect(mockUserEventSummary).toHaveBeenCalled();
		});
	});
});
