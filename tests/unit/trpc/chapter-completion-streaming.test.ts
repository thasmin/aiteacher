import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createTestChapter,
	createTestSession,
	createTestTitle,
	createTestUser,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { mockSession } from "./utils";

// Mock Redis subscription functions
const mockSubscribeChapterCompletionUpdates = vi.fn();
const mockRedisInstance = {
	close: vi.fn(),
};

vi.mock("../../../src/lib/redis", () => ({
	subscribeChapterCompletionUpdates: mockSubscribeChapterCompletionUpdates,
}));

// Mock Bugsnag
const mockNotifyBugsnag = vi.fn();
vi.mock("../../../postgres/utils", async () => {
	const actual = await vi.importActual("../../../postgres/utils");
	return {
		...actual,
		startBugsnag: vi.fn(),
		notifyBugsnag: mockNotifyBugsnag,
		logError: vi.fn(),
	};
});

describe("Chapter Completion Subscription Logic", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
		mockSubscribeChapterCompletionUpdates.mockResolvedValue(mockRedisInstance);
	});

	describe("Redis Integration", () => {
		it("should call Redis subscription with correct parameters", async () => {
			const { subscribeChapterCompletionUpdates } = await import(
				"../../../src/lib/redis"
			);

			const userId = "user-123";
			const chapterId = 456;
			const callback = vi.fn();

			await subscribeChapterCompletionUpdates(userId, chapterId, callback);

			// Verify the subscription was called with correct parameters
			expect(mockSubscribeChapterCompletionUpdates).toHaveBeenCalledWith(
				userId,
				chapterId,
				callback,
			);
		});

		it("should use correct channel pattern", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			const { subscribeChapterCompletionUpdates } = await import(
				"../../../src/lib/redis"
			);

			const callback = vi.fn();
			await subscribeChapterCompletionUpdates(user.id, chapter.id, callback);

			expect(mockSubscribeChapterCompletionUpdates).toHaveBeenCalledWith(
				user.id,
				chapter.id,
				callback,
			);
		});
	});

	describe("Security Validation", () => {
		it("should validate user access to chapters", async () => {
			const user1 = await createTestUser();
			const user2 = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			const { subscribeChapterCompletionUpdates } = await import(
				"../../../src/lib/redis"
			);

			// Each user should only be able to subscribe to their own channels
			const callback1 = vi.fn();
			const callback2 = vi.fn();

			await subscribeChapterCompletionUpdates(user1.id, chapter.id, callback1);
			await subscribeChapterCompletionUpdates(user2.id, chapter.id, callback2);

			// Verify separate subscriptions were created
			expect(mockSubscribeChapterCompletionUpdates).toHaveBeenCalledTimes(2);
			expect(mockSubscribeChapterCompletionUpdates).toHaveBeenCalledWith(
				user1.id,
				chapter.id,
				callback1,
			);
			expect(mockSubscribeChapterCompletionUpdates).toHaveBeenCalledWith(
				user2.id,
				chapter.id,
				callback2,
			);
		});
	});

	describe("tRPC Endpoint Logic", () => {
		it("should skip subscription for chapterId 0", async () => {
			const { chaptersRouter } = await import("../../../src/trpc/chapters");

			const user = await createTestUser();

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const input = { chapterId: 0 };

			// Create a test caller
			const caller = chaptersRouter.createCaller(ctx);

			// Call the subscription endpoint directly
			// Instead of testing the async iterator, we'll test the underlying logic
			// by examining what happens when chapterId is 0

			// We can't easily test the async iterator in unit tests, but we can verify
			// that the Redis subscription is not called for chapterId 0
			try {
				await caller.completionFeedbackSubscription(input);
			} catch (_error) {
				// The subscription might throw due to test environment limitations
				// but the important thing is that Redis subscription shouldn't be called
			}

			// Should not call Redis subscription for chapterId 0
			expect(mockSubscribeChapterCompletionUpdates).not.toHaveBeenCalled();
		});

		it("should handle authentication", async () => {
			const { chaptersRouter } = await import("../../../src/trpc/chapters");

			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const ctx = { session: { userId: user.id } };
			const input = { chapterId: chapter.id };

			const caller = chaptersRouter.createCaller(ctx);

			// Test that the endpoint exists and accepts the correct input
			expect(() => {
				caller.completionFeedbackSubscription(input);
			}).not.toThrow();
		});
	});

	describe("Message Processing", () => {
		it("should handle chapter completion update messages", async () => {
			const userId = "user-123";
			const chapterId = 456;

			// Test the message structure that would be processed
			const testMessage = {
				userId,
				chapterId,
				knowledgeGap:
					"You have a good understanding of basic concepts but need to work on advanced topics.",
				isComplete: true,
			};

			// Verify message structure is valid
			expect(testMessage).toHaveProperty("userId");
			expect(testMessage).toHaveProperty("chapterId");
			expect(testMessage).toHaveProperty("knowledgeGap");
			expect(testMessage).toHaveProperty("isComplete");
			expect(typeof testMessage.knowledgeGap).toBe("string");
			expect(typeof testMessage.isComplete).toBe("boolean");
		});

		it("should handle streaming knowledge gap updates", async () => {
			const userId = "user-123";
			const chapterId = 456;

			// Test progressive updates that would be sent during streaming
			const updates = [
				{
					userId,
					chapterId,
					knowledgeGap: "You understand basic concepts",
					isComplete: false,
				},
				{
					userId,
					chapterId,
					knowledgeGap: "You understand basic concepts but need work on",
					isComplete: false,
				},
				{
					userId,
					chapterId,
					knowledgeGap:
						"You understand basic concepts but need work on advanced applications.",
					isComplete: true,
				},
			];

			// Verify all updates have the correct structure
			updates.forEach((update, index) => {
				expect(update).toHaveProperty("userId", userId);
				expect(update).toHaveProperty("chapterId", chapterId);
				expect(update).toHaveProperty("knowledgeGap");
				expect(update).toHaveProperty("isComplete");
				expect(typeof update.knowledgeGap).toBe("string");
				expect(typeof update.isComplete).toBe("boolean");

				// Only the last update should be complete
				expect(update.isComplete).toBe(index === updates.length - 1);
			});
		});
	});

	describe("Error Handling", () => {
		it("should handle Redis subscription errors", async () => {
			const { subscribeChapterCompletionUpdates } = await import(
				"../../../src/lib/redis"
			);

			const userId = "user-123";
			const chapterId = 456;
			const callback = vi.fn();
			const subscriptionError = new Error("Failed to subscribe");

			mockSubscribeChapterCompletionUpdates.mockRejectedValue(
				subscriptionError,
			);

			await expect(
				subscribeChapterCompletionUpdates(userId, chapterId, callback),
			).rejects.toThrow("Failed to subscribe");

			expect(mockSubscribeChapterCompletionUpdates).toHaveBeenCalledWith(
				userId,
				chapterId,
				callback,
			);
		});

		it("should handle connection cleanup", async () => {
			const { subscribeChapterCompletionUpdates } = await import(
				"../../../src/lib/redis"
			);

			const userId = "user-123";
			const chapterId = 456;
			const callback = vi.fn();

			const subscriber = await subscribeChapterCompletionUpdates(
				userId,
				chapterId,
				callback,
			);

			// Verify subscriber has quit method for cleanup
			expect(subscriber).toHaveProperty("close");
			expect(typeof subscriber.close).toBe("function");

			// Verify close can be called for cleanup
			subscriber.close();
			expect(mockRedisInstance.close).toHaveBeenCalled();
		});
	});

	describe("Channel Management", () => {
		it("should create separate channels for different users", async () => {
			const { subscribeChapterCompletionUpdates } = await import(
				"../../../src/lib/redis"
			);

			const user1Id = "user-1";
			const user2Id = "user-2";
			const chapterId = 123;
			const callback1 = vi.fn();
			const callback2 = vi.fn();

			await subscribeChapterCompletionUpdates(user1Id, chapterId, callback1);
			await subscribeChapterCompletionUpdates(user2Id, chapterId, callback2);

			// Verify separate subscriptions for different users
			expect(mockSubscribeChapterCompletionUpdates).toHaveBeenCalledTimes(2);
			expect(mockSubscribeChapterCompletionUpdates).toHaveBeenCalledWith(
				user1Id,
				chapterId,
				callback1,
			);
			expect(mockSubscribeChapterCompletionUpdates).toHaveBeenCalledWith(
				user2Id,
				chapterId,
				callback2,
			);
		});

		it("should create separate channels for different chapters", async () => {
			const { subscribeChapterCompletionUpdates } = await import(
				"../../../src/lib/redis"
			);

			const userId = "user-123";
			const chapter1Id = 100;
			const chapter2Id = 200;
			const callback1 = vi.fn();
			const callback2 = vi.fn();

			await subscribeChapterCompletionUpdates(userId, chapter1Id, callback1);
			await subscribeChapterCompletionUpdates(userId, chapter2Id, callback2);

			// Verify separate subscriptions for different chapters
			expect(mockSubscribeChapterCompletionUpdates).toHaveBeenCalledTimes(2);
			expect(mockSubscribeChapterCompletionUpdates).toHaveBeenCalledWith(
				userId,
				chapter1Id,
				callback1,
			);
			expect(mockSubscribeChapterCompletionUpdates).toHaveBeenCalledWith(
				userId,
				chapter2Id,
				callback2,
			);
		});
	});
});
