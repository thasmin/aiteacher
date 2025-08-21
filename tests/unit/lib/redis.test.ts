import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FeedbackUpdate } from "../../../src/lib/redis";

// Mock ioredis
const mockPublish = vi.fn();
const mockSubscribe = vi.fn();
const mockOn = vi.fn();
const mockQuit = vi.fn();

const mockRedisInstance = {
	publish: mockPublish,
	subscribe: mockSubscribe,
	on: mockOn,
	quit: mockQuit,
};

vi.mock("ioredis", () => {
	return {
		default: vi.fn(() => mockRedisInstance),
	};
});

// Mock Bugsnag notification
const mockNotifyBugsnag = vi.fn();
vi.mock("../../../postgres/utils", () => ({
	notifyBugsnag: mockNotifyBugsnag,
}));

describe("Redis Pub/Sub", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		// Clear any cached Redis instances
		vi.resetModules();
	});

	describe("publishFeedbackUpdate", () => {
		it("should publish feedback update to Redis channel", async () => {
			// Set environment variable before importing
			vi.stubEnv("REDIS_URL", "redis://localhost:6379");

			const { publishFeedbackUpdate } = await import("../../../src/lib/redis");

			const channel = "feedback:123";
			const data: FeedbackUpdate = {
				answerId: 1,
				evalId: 123,
				userId: "user-123",
				questionId: 456,
				feedback: "Great answer!",
				score: 85,
				isCorrect: true,
				isComplete: false,
			};

			mockPublish.mockResolvedValue(1);

			await publishFeedbackUpdate(channel, data);

			expect(mockPublish).toHaveBeenCalledWith(channel, JSON.stringify(data));
		});

		it("should handle Redis publish errors", async () => {
			// Set environment variable before importing
			vi.stubEnv("REDIS_URL", "redis://localhost:6379");

			const { publishFeedbackUpdate } = await import("../../../src/lib/redis");

			const channel = "feedback:123";
			const data: FeedbackUpdate = {
				answerId: 1,
				evalId: 123,
				userId: "user-123",
				questionId: 456,
				feedback: "Great answer!",
				score: 85,
				isCorrect: true,
				isComplete: false,
			};

			const publishError = new Error("Redis connection failed");
			mockPublish.mockRejectedValue(publishError);

			await expect(publishFeedbackUpdate(channel, data)).rejects.toThrow(
				"Redis connection failed",
			);

			expect(mockNotifyBugsnag).toHaveBeenCalledWith(
				"Failed to publish feedback update",
				publishError,
			);
		});

		it("should serialize complex feedback data correctly", async () => {
			// Set environment variable before importing
			vi.stubEnv("REDIS_URL", "redis://localhost:6379");

			const { publishFeedbackUpdate } = await import("../../../src/lib/redis");

			const channel = "feedback:999";
			const data: FeedbackUpdate = {
				answerId: 42,
				evalId: 999,
				userId: "user-abc",
				questionId: 789,
				feedback:
					"Your answer shows good understanding, but could be improved by...",
				score: null,
				isCorrect: null,
				isComplete: true,
			};

			mockPublish.mockResolvedValue(1);

			await publishFeedbackUpdate(channel, data);

			expect(mockPublish).toHaveBeenCalledWith(channel, JSON.stringify(data));
		});

		it("should throw error when REDIS_URL is not set", async () => {
			// Don't set REDIS_URL environment variable
			delete process.env.REDIS_URL;

			const { publishFeedbackUpdate } = await import("../../../src/lib/redis");

			const channel = "feedback:123";
			const data: FeedbackUpdate = {
				answerId: 1,
				evalId: 123,
				userId: "user-123",
				questionId: 456,
				feedback: "Great answer!",
				score: 85,
				isCorrect: true,
				isComplete: false,
			};

			await expect(publishFeedbackUpdate(channel, data)).rejects.toThrow(
				"REDIS_URL environment variable is required",
			);
		});
	});

	describe("subscribeFeedbackUpdates", () => {
		it("should subscribe to Redis channel and handle messages", async () => {
			// Set environment variable before importing
			vi.stubEnv("REDIS_URL", "redis://localhost:6379");

			const { subscribeFeedbackUpdates } = await import(
				"../../../src/lib/redis"
			);

			const channel = "feedback:123";
			const callback = vi.fn();
			const testMessage: FeedbackUpdate = {
				answerId: 1,
				evalId: 123,
				userId: "user-123",
				questionId: 456,
				feedback: "Good work!",
				score: 90,
				isCorrect: true,
				isComplete: true,
			};

			mockSubscribe.mockResolvedValue(1);
			mockOn.mockImplementation((event, handler) => {
				if (event === "message") {
					// Simulate receiving a message
					setTimeout(() => {
						handler(channel, JSON.stringify(testMessage));
					}, 10);
				}
			});

			const subscriber = await subscribeFeedbackUpdates(channel, callback);

			expect(mockSubscribe).toHaveBeenCalledWith(channel);
			expect(mockOn).toHaveBeenCalledWith("message", expect.any(Function));

			// Wait for the message to be processed
			await new Promise((resolve) => setTimeout(resolve, 20));

			expect(callback).toHaveBeenCalledWith(testMessage);
			expect(subscriber).toBe(mockRedisInstance);
		});

		it("should handle JSON parsing errors in messages", async () => {
			// Set environment variable before importing
			vi.stubEnv("REDIS_URL", "redis://localhost:6379");

			const { subscribeFeedbackUpdates } = await import(
				"../../../src/lib/redis"
			);

			const channel = "feedback:123";
			const callback = vi.fn();

			mockSubscribe.mockResolvedValue(1);
			mockOn.mockImplementation((event, handler) => {
				if (event === "message") {
					// Simulate receiving invalid JSON
					setTimeout(() => {
						handler(channel, "invalid json");
					}, 10);
				}
			});

			await subscribeFeedbackUpdates(channel, callback);

			// Wait for the message to be processed
			await new Promise((resolve) => setTimeout(resolve, 20));

			expect(callback).not.toHaveBeenCalled();
			expect(mockNotifyBugsnag).toHaveBeenCalledWith(
				"Failed to parse feedback update message",
				expect.any(Error),
			);
		});

		it("should ignore empty messages", async () => {
			// Set environment variable before importing
			vi.stubEnv("REDIS_URL", "redis://localhost:6379");

			const { subscribeFeedbackUpdates } = await import(
				"../../../src/lib/redis"
			);

			const channel = "feedback:123";
			const callback = vi.fn();

			mockSubscribe.mockResolvedValue(1);
			mockOn.mockImplementation((event, handler) => {
				if (event === "message") {
					// Simulate receiving empty message
					setTimeout(() => {
						handler(channel, "");
					}, 10);
				}
			});

			await subscribeFeedbackUpdates(channel, callback);

			// Wait for the message to be processed
			await new Promise((resolve) => setTimeout(resolve, 20));

			expect(callback).not.toHaveBeenCalled();
			expect(mockNotifyBugsnag).not.toHaveBeenCalled();
		});

		it("should handle subscription errors", async () => {
			// Set environment variable before importing
			vi.stubEnv("REDIS_URL", "redis://localhost:6379");

			const { subscribeFeedbackUpdates } = await import(
				"../../../src/lib/redis"
			);

			const channel = "feedback:123";
			const callback = vi.fn();
			const subscribeError = new Error("Failed to subscribe");

			mockSubscribe.mockRejectedValue(subscribeError);

			await expect(subscribeFeedbackUpdates(channel, callback)).rejects.toThrow(
				"Failed to subscribe",
			);

			expect(mockNotifyBugsnag).toHaveBeenCalledWith(
				"Failed to subscribe to feedback updates:",
				subscribeError,
			);
		});

		it("should handle multiple messages in sequence", async () => {
			// Set environment variable before importing
			vi.stubEnv("REDIS_URL", "redis://localhost:6379");

			const { subscribeFeedbackUpdates } = await import(
				"../../../src/lib/redis"
			);

			const channel = "feedback:123";
			const callback = vi.fn();
			const messages: FeedbackUpdate[] = [
				{
					answerId: 1,
					evalId: 123,
					userId: "user-123",
					questionId: 456,
					feedback: "Partial feedback...",
					score: null,
					isCorrect: null,
					isComplete: false,
				},
				{
					answerId: 1,
					evalId: 123,
					userId: "user-123",
					questionId: 456,
					feedback: "Complete feedback with more details.",
					score: 85,
					isCorrect: true,
					isComplete: true,
				},
			];

			mockSubscribe.mockResolvedValue(1);
			mockOn.mockImplementation((event, handler) => {
				if (event === "message") {
					// Simulate receiving multiple messages
					messages.forEach((msg, index) => {
						setTimeout(
							() => {
								handler(channel, JSON.stringify(msg));
							},
							(index + 1) * 10,
						);
					});
				}
			});

			await subscribeFeedbackUpdates(channel, callback);

			// Wait for all messages to be processed
			await new Promise((resolve) => setTimeout(resolve, 50));

			expect(callback).toHaveBeenCalledTimes(2);
			expect(callback).toHaveBeenNthCalledWith(1, messages[0]);
			expect(callback).toHaveBeenNthCalledWith(2, messages[1]);
		});

		it("should throw error when REDIS_URL is not set", async () => {
			// Don't set REDIS_URL environment variable
			delete process.env.REDIS_URL;

			const { subscribeFeedbackUpdates } = await import(
				"../../../src/lib/redis"
			);

			const channel = "feedback:123";
			const callback = vi.fn();

			await expect(subscribeFeedbackUpdates(channel, callback)).rejects.toThrow(
				"REDIS_URL environment variable is required",
			);
		});
	});

	describe("FeedbackUpdate interface", () => {
		it("should handle all required fields", async () => {
			// Set environment variable before importing
			vi.stubEnv("REDIS_URL", "redis://localhost:6379");

			const { publishFeedbackUpdate } = await import("../../../src/lib/redis");

			const channel = "feedback:test";
			const completeData: FeedbackUpdate = {
				answerId: 123,
				evalId: 456,
				userId: "test-user",
				questionId: 789,
				feedback: "Test feedback",
				score: 95,
				isCorrect: true,
				isComplete: true,
			};

			mockPublish.mockResolvedValue(1);

			await publishFeedbackUpdate(channel, completeData);

			expect(mockPublish).toHaveBeenCalledWith(
				channel,
				JSON.stringify(completeData),
			);
		});

		it("should handle nullable fields correctly", async () => {
			// Set environment variable before importing
			vi.stubEnv("REDIS_URL", "redis://localhost:6379");

			const { publishFeedbackUpdate } = await import("../../../src/lib/redis");

			const channel = "feedback:test";
			const dataWithNulls: FeedbackUpdate = {
				answerId: 123,
				evalId: 456,
				userId: "test-user",
				questionId: 789,
				feedback: "Processing...",
				score: null,
				isCorrect: null,
				isComplete: false,
			};

			mockPublish.mockResolvedValue(1);

			await publishFeedbackUpdate(channel, dataWithNulls);

			expect(mockPublish).toHaveBeenCalledWith(
				channel,
				JSON.stringify(dataWithNulls),
			);
		});
	});
});
