import Redis from "ioredis";
import { logError, notifyBugsnag } from "../../postgres/utils";

export interface FeedbackUpdate {
	answerId: number;
	evalId: number;
	userId: string;
	questionId: number;
	feedback: string;
	score: number | null;
	isCorrect: boolean | null;
	isComplete: boolean;
}

export interface ChapterCompletionUpdate {
	userId: string;
	chapterId: number;
	knowledgeGap: string;
	isComplete: boolean;
}

let publisher: Redis | null = null;

const getRedisUrl = (): string => {
	const redisUrl = process.env.REDIS_URL;
	if (!redisUrl) {
		throw new Error("REDIS_URL environment variable is required");
	}
	return redisUrl;
};

const getPublisher = (): Redis => {
	if (!publisher) {
		const redisUrl = getRedisUrl();
		publisher = new Redis(redisUrl);

		// In test mode, suppress connection termination errors
		if (process.env.NODE_ENV === "test") {
			publisher.on("error", (err) => {
				// Silently ignore connection errors in test mode
				const isConnectionError =
					err.message?.includes("ECONNRESET") ||
					err.message?.includes("ECONNREFUSED");
				if (!isConnectionError) {
					logError("Unexpected Redis error:", err);
				}
			});
		}
	}
	return publisher;
};

export const publishFeedbackUpdate = async (
	channel: string,
	data: FeedbackUpdate,
) => {
	try {
		const redis = getPublisher();
		await redis.publish(channel, JSON.stringify(data));
	} catch (error) {
		notifyBugsnag("Failed to publish feedback update", error);
		throw error;
	}
};

export const subscribeFeedbackUpdates = async (
	channel: string,
	callback: (data: FeedbackUpdate) => void,
) => {
	try {
		const redisUrl = getRedisUrl();
		const subscriber = new Redis(redisUrl);
		await subscriber.subscribe(channel);
		subscriber.on("message", (_channel, message) => {
			if (!message) return;
			try {
				callback(JSON.parse(message));
			} catch (error) {
				notifyBugsnag("Failed to parse feedback update message", error);
			}
		});
		return subscriber;
	} catch (error) {
		notifyBugsnag("Failed to subscribe to feedback updates:", error);
		throw error;
	}
};

const chapterCompletionChannel = (userId: string, chapterId: number) =>
	`user${userId}:chapter:${chapterId}:knowledgeGap`;

export const publishChapterCompletionUpdate = async (
	data: ChapterCompletionUpdate,
) => {
	try {
		const redis = getPublisher();
		await redis.publish(
			chapterCompletionChannel(data.userId, data.chapterId),
			JSON.stringify(data),
		);
	} catch (error) {
		notifyBugsnag("Failed to publish chapter completion update", error);
		throw error;
	}
};

export const subscribeChapterCompletionUpdates = async (
	userId: string,
	chapterId: number,
	callback: (data: ChapterCompletionUpdate) => void,
) => {
	try {
		const redisUrl = getRedisUrl();
		const subscriber = new Redis(redisUrl);
		await subscriber.subscribe(chapterCompletionChannel(userId, chapterId));
		subscriber.on("message", (_channel, message) => {
			if (!message) return;
			try {
				callback(JSON.parse(message));
			} catch (error) {
				notifyBugsnag(
					"Failed to parse chapter completion update message",
					error,
				);
			}
		});
		return subscriber;
	} catch (error) {
		notifyBugsnag("Failed to subscribe to chapter completion updates:", error);
		throw error;
	}
};
