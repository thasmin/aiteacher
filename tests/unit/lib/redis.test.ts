/** biome-ignore-all lint/style/noNonNullAssertion: typescript thinks subscribeHandler is never because it is set in a callback */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FeedbackUpdate } from "../../../src/lib/redis";

// Mock bun redis client
const mockPublish = vi.fn();
const mockSubscribe = vi.fn();

const mockRedisInstance = {
	publish: mockPublish,
	subscribe: mockSubscribe,
};

vi.mock("bun", () => {
	return {
		RedisClient: vi.fn(function (this: any, _config?: string) {
			return mockRedisInstance;
		}),
	};
});

// Mock Bugsnag notification
const mockNotifyBugsnag = vi.fn();
const mockLogError = vi.fn();
vi.mock("../../../postgres/utils", () => ({
	notifyBugsnag: mockNotifyBugsnag,
	logError: mockLogError,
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

			let subscribeHandler: ((message: string) => void) | null = null;
			mockSubscribe.mockImplementation(
				(_channel: string, handler: (message: string) => void) => {
					subscribeHandler = handler;
					return Promise.resolve();
				},
			);

			const subscriberPromise = subscribeFeedbackUpdates(channel, callback);

			// Wait for the handler to be set
			await new Promise((resolve) => setTimeout(resolve, 5));

			subscribeHandler!(JSON.stringify(testMessage));

			const subscriber = await subscriberPromise;

			expect(mockSubscribe).toHaveBeenCalledWith(channel, expect.any(Function));

			// Wait for the callback to be processed
			await new Promise((resolve) => setTimeout(resolve, 10));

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

			let subscribeHandler: ((message: string) => void) | null = null;
			mockSubscribe.mockImplementation(
				(_channel: string, handler: (message: string) => void) => {
					subscribeHandler = handler;
					return Promise.resolve();
				},
			);

			const subscriberPromise = subscribeFeedbackUpdates(channel, callback);

			// Wait for the handler to be set
			await new Promise((resolve) => setTimeout(resolve, 5));

			subscribeHandler!("invalid json");

			await subscriberPromise;

			// Wait for the callback to be processed
			await new Promise((resolve) => setTimeout(resolve, 10));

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

			let subscribeHandler: ((message: string) => void) | null = null;
			mockSubscribe.mockImplementation(
				(_channel: string, handler: (message: string) => void) => {
					subscribeHandler = handler;
					return Promise.resolve();
				},
			);

			const subscriberPromise = subscribeFeedbackUpdates(channel, callback);

			// Wait for the handler to be set
			await new Promise((resolve) => setTimeout(resolve, 5));

			subscribeHandler!("");

			await subscriberPromise;

			// Wait for the callback to be processed
			await new Promise((resolve) => setTimeout(resolve, 10));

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
				subscribeError,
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

			let subscribeHandler: ((message: string) => void) | null = null;
			mockSubscribe.mockImplementation(
				(_channel: string, handler: (message: string) => void) => {
					subscribeHandler = handler;
					return Promise.resolve();
				},
			);

			const subscriberPromise = subscribeFeedbackUpdates(channel, callback);

			// Wait for the handler to be set
			await new Promise((resolve) => setTimeout(resolve, 5));

			messages.forEach((msg, index) => {
				setTimeout(
					() => {
						subscribeHandler!(JSON.stringify(msg));
					},
					(index + 1) * 10,
				);
			});

			await subscriberPromise;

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

	describe("Chapter Completion Pub/Sub", () => {
		describe("publishChapterCompletionUpdate", () => {
			it("should publish chapter completion update to Redis channel", async () => {
				// Set environment variable before importing
				vi.stubEnv("REDIS_URL", "redis://localhost:6379");

				const { publishChapterCompletionUpdate } = await import(
					"../../../src/lib/redis"
				);

				const data = {
					userId: "user-123",
					chapterId: 456,
					knowledgeGap:
						"You have a good understanding of basic concepts but need to work on advanced topics.",
					isComplete: true,
				};

				mockPublish.mockResolvedValue(1);

				await publishChapterCompletionUpdate(data);

				const expectedChannel = `user${data.userId}:chapter:${data.chapterId}:knowledgeGap`;
				expect(mockPublish).toHaveBeenCalledWith(
					expectedChannel,
					JSON.stringify(data),
				);
			});

			it("should handle Redis publish errors for chapter completion", async () => {
				// Set environment variable before importing
				vi.stubEnv("REDIS_URL", "redis://localhost:6379");

				const { publishChapterCompletionUpdate } = await import(
					"../../../src/lib/redis"
				);

				const data = {
					userId: "user-123",
					chapterId: 456,
					knowledgeGap: "Test knowledge gap",
					isComplete: false,
				};

				const publishError = new Error("Redis connection failed");
				mockPublish.mockRejectedValue(publishError);

				await expect(publishChapterCompletionUpdate(data)).rejects.toThrow(
					"Redis connection failed",
				);

				expect(mockNotifyBugsnag).toHaveBeenCalledWith(
					"Failed to publish chapter completion update",
					publishError,
				);
			});

			it("should handle streaming updates with partial content", async () => {
				// Set environment variable before importing
				vi.stubEnv("REDIS_URL", "redis://localhost:6379");

				const { publishChapterCompletionUpdate } = await import(
					"../../../src/lib/redis"
				);

				const partialData = {
					userId: "user-456",
					chapterId: 789,
					knowledgeGap: "You need to work on",
					isComplete: false,
				};

				mockPublish.mockResolvedValue(1);

				await publishChapterCompletionUpdate(partialData);

				const expectedChannel = `user${partialData.userId}:chapter:${partialData.chapterId}:knowledgeGap`;
				expect(mockPublish).toHaveBeenCalledWith(
					expectedChannel,
					JSON.stringify(partialData),
				);
			});

			it("should throw error when REDIS_URL is not set", async () => {
				// Don't set REDIS_URL environment variable
				delete process.env.REDIS_URL;

				const { publishChapterCompletionUpdate } = await import(
					"../../../src/lib/redis"
				);

				const data = {
					userId: "user-123",
					chapterId: 456,
					knowledgeGap: "Test knowledge gap",
					isComplete: true,
				};

				await expect(publishChapterCompletionUpdate(data)).rejects.toThrow(
					"REDIS_URL environment variable is required",
				);
			});
		});

		describe("subscribeChapterCompletionUpdates", () => {
			it("should subscribe to chapter completion Redis channel", async () => {
				// Set environment variable before importing
				vi.stubEnv("REDIS_URL", "redis://localhost:6379");

				const { subscribeChapterCompletionUpdates } = await import(
					"../../../src/lib/redis"
				);

				const userId = "user-123";
				const chapterId = 456;
				const callback = vi.fn();

				let subscribeHandler: ((message: string) => void) | null = null;
				mockSubscribe.mockImplementation(
					(_channel: string, handler: (message: string) => void) => {
						subscribeHandler = handler;
						return Promise.resolve();
					},
				);

				const subscriberPromise = subscribeChapterCompletionUpdates(
					userId,
					chapterId,
					callback,
				);

				// Wait for the handler to be set
				await new Promise((resolve) => setTimeout(resolve, 5));

				const expectedChannel = `user${userId}:chapter:${chapterId}:knowledgeGap`;
				const testMessage = {
					userId,
					chapterId,
					knowledgeGap: "Great progress on understanding the concepts!",
					isComplete: true,
				};

				subscribeHandler!(JSON.stringify(testMessage));

				const subscriber = await subscriberPromise;

				expect(mockSubscribe).toHaveBeenCalledWith(
					expectedChannel,
					expect.any(Function),
				);

				// Wait for the callback to be processed
				await new Promise((resolve) => setTimeout(resolve, 10));

				expect(callback).toHaveBeenCalledWith(testMessage);
				expect(subscriber).toBe(mockRedisInstance);
			});

			it("should handle JSON parsing errors in chapter completion messages", async () => {
				// Set environment variable before importing
				vi.stubEnv("REDIS_URL", "redis://localhost:6379");

				const { subscribeChapterCompletionUpdates } = await import(
					"../../../src/lib/redis"
				);

				const userId = "user-123";
				const chapterId = 456;
				const callback = vi.fn();

				let subscribeHandler: ((message: string) => void) | null = null;
				mockSubscribe.mockImplementation(
					(_channel: string, handler: (message: string) => void) => {
						subscribeHandler = handler;
						return Promise.resolve();
					},
				);

				const subscriberPromise = subscribeChapterCompletionUpdates(
					userId,
					chapterId,
					callback,
				);

				// Wait for the handler to be set
				await new Promise((resolve) => setTimeout(resolve, 5));

				subscribeHandler!("invalid json");

				await subscriberPromise;

				// Wait for the callback to be processed
				await new Promise((resolve) => setTimeout(resolve, 10));

				expect(callback).not.toHaveBeenCalled();
				expect(mockNotifyBugsnag).toHaveBeenCalledWith(
					"Failed to parse chapter completion update message",
					expect.any(Error),
				);
			});

			it("should ignore empty chapter completion messages", async () => {
				// Set environment variable before importing
				vi.stubEnv("REDIS_URL", "redis://localhost:6379");

				const { subscribeChapterCompletionUpdates } = await import(
					"../../../src/lib/redis"
				);

				const userId = "user-123";
				const chapterId = 456;
				const callback = vi.fn();

				let subscribeHandler: ((message: string) => void) | null = null;
				mockSubscribe.mockImplementation(
					(_channel: string, handler: (message: string) => void) => {
						subscribeHandler = handler;
						return Promise.resolve();
					},
				);

				const subscriberPromise = subscribeChapterCompletionUpdates(
					userId,
					chapterId,
					callback,
				);

				// Wait for the handler to be set
				await new Promise((resolve) => setTimeout(resolve, 5));
				subscribeHandler!("");
				await subscriberPromise;

				// Wait for the callback to be processed
				await new Promise((resolve) => setTimeout(resolve, 10));

				expect(callback).not.toHaveBeenCalled();
				expect(mockNotifyBugsnag).not.toHaveBeenCalled();
			});

			it("should handle chapter completion subscription errors", async () => {
				// Set environment variable before importing
				vi.stubEnv("REDIS_URL", "redis://localhost:6379");

				const { subscribeChapterCompletionUpdates } = await import(
					"../../../src/lib/redis"
				);

				const userId = "user-123";
				const chapterId = 456;
				const callback = vi.fn();
				const subscribeError = new Error("subscribeError");

				mockSubscribe.mockRejectedValue(subscribeError);

				await expect(
					subscribeChapterCompletionUpdates(userId, chapterId, callback),
				).rejects.toThrow(subscribeError);

				expect(mockNotifyBugsnag).toHaveBeenCalledWith(
					"Failed to subscribe to chapter completion updates:",
					subscribeError,
				);
			});

			it("should handle multiple chapter completion messages in sequence", async () => {
				// Set environment variable before importing
				vi.stubEnv("REDIS_URL", "redis://localhost:6379");

				const { subscribeChapterCompletionUpdates } = await import(
					"../../../src/lib/redis"
				);

				const userId = "user-123";
				const chapterId = 456;
				const callback = vi.fn();
				const messages = [
					{
						userId,
						chapterId,
						knowledgeGap: "You have a basic understanding",
						isComplete: false,
					},
					{
						userId,
						chapterId,
						knowledgeGap:
							"You have a basic understanding but need to work on advanced concepts.",
						isComplete: true,
					},
				];

				let subscribeHandler: ((message: string) => void) | null = null;
				mockSubscribe.mockImplementation(
					(_channel: string, handler: (message: string) => void) => {
						subscribeHandler = handler;
						return Promise.resolve();
					},
				);

				const subscriberPromise = subscribeChapterCompletionUpdates(
					userId,
					chapterId,
					callback,
				);

				// Wait for the handler to be set
				await new Promise((resolve) => setTimeout(resolve, 5));

				messages.forEach((msg, index) => {
					setTimeout(
						() => {
							if (!subscribeHandler)
								throw new Error("Subscribe handler not set");
							subscribeHandler(JSON.stringify(msg));
						},
						(index + 1) * 10,
					);
				});

				await subscriberPromise;

				// Wait for all messages to be processed
				await new Promise((resolve) => setTimeout(resolve, 50));

				expect(callback).toHaveBeenCalledTimes(2);
				expect(callback).toHaveBeenNthCalledWith(1, messages[0]);
				expect(callback).toHaveBeenNthCalledWith(2, messages[1]);
			});

			it("should throw error when REDIS_URL is not set", async () => {
				// Don't set REDIS_URL environment variable
				delete process.env.REDIS_URL;

				const { subscribeChapterCompletionUpdates } = await import(
					"../../../src/lib/redis"
				);

				const userId = "user-123";
				const chapterId = 456;
				const callback = vi.fn();

				await expect(
					subscribeChapterCompletionUpdates(userId, chapterId, callback),
				).rejects.toThrow("REDIS_URL environment variable is required");
			});
		});

		describe("ChapterCompletionUpdate interface", () => {
			it("should handle all required fields", async () => {
				// Set environment variable before importing
				vi.stubEnv("REDIS_URL", "redis://localhost:6379");

				const { publishChapterCompletionUpdate } = await import(
					"../../../src/lib/redis"
				);

				const completeData = {
					userId: "test-user",
					chapterId: 123,
					knowledgeGap:
						"Complete knowledge gap analysis with detailed feedback.",
					isComplete: true,
				};

				mockPublish.mockResolvedValue(1);

				await publishChapterCompletionUpdate(completeData);

				const expectedChannel = `user${completeData.userId}:chapter:${completeData.chapterId}:knowledgeGap`;
				expect(mockPublish).toHaveBeenCalledWith(
					expectedChannel,
					JSON.stringify(completeData),
				);
			});

			it("should handle partial streaming data correctly", async () => {
				// Set environment variable before importing
				vi.stubEnv("REDIS_URL", "redis://localhost:6379");

				const { publishChapterCompletionUpdate } = await import(
					"../../../src/lib/redis"
				);

				const partialData = {
					userId: "test-user",
					chapterId: 123,
					knowledgeGap: "Processing your assessment",
					isComplete: false,
				};

				mockPublish.mockResolvedValue(1);

				await publishChapterCompletionUpdate(partialData);

				const expectedChannel = `user${partialData.userId}:chapter:${partialData.chapterId}:knowledgeGap`;
				expect(mockPublish).toHaveBeenCalledWith(
					expectedChannel,
					JSON.stringify(partialData),
				);
			});
		});

		describe("Channel naming consistency", () => {
			it("should use consistent channel patterns", async () => {
				// Set environment variable before importing
				vi.stubEnv("REDIS_URL", "redis://localhost:6379");

				const {
					publishChapterCompletionUpdate,
					subscribeChapterCompletionUpdates,
				} = await import("../../../src/lib/redis");

				const userId = "user-789";
				const chapterId = 321;
				const callback = vi.fn();

				mockPublish.mockResolvedValue(1);
				mockSubscribe.mockResolvedValue(1);

				// Publish a message
				await publishChapterCompletionUpdate({
					userId,
					chapterId,
					knowledgeGap: "Test message",
					isComplete: false,
				});

				// Subscribe to the same channel
				await subscribeChapterCompletionUpdates(userId, chapterId, callback);

				const expectedChannel = `user${userId}:chapter:${chapterId}:knowledgeGap`;

				// Both should use the same channel pattern
				expect(mockPublish).toHaveBeenCalledWith(
					expectedChannel,
					expect.any(String),
				);
				expect(mockSubscribe).toHaveBeenCalledWith(
					expectedChannel,
					expect.any(Function),
				);
			});
		});
	});
});
