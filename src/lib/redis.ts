import { RedisClient } from "bun";
import { logError, notifyBugsnag } from "../../postgres/utils";
import { toError } from "./errors";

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

export interface AluFeedbackUpdate {
	answerId: number;
	sessionId: number;
	userId: string;
	questionId: number;
	feedback: string;
	isComplete: boolean;
}

let publisher: RedisClient | null = null;

const getRedisUrl = (): string => {
	let redisUrl = process.env.REDIS_URL;
	if (!redisUrl) {
		throw new Error("REDIS_URL environment variable is required");
	}
	if (redisUrl.includes(" ")) {
		logError("REDIS_URL contains spaces, which is likely a misconfiguration.");
		redisUrl = redisUrl.slice(0, redisUrl.indexOf(" "));
	}
	return redisUrl;
};

const getPublisher = (): RedisClient => {
	if (!publisher) {
		const redisUrl = getRedisUrl();
		publisher = new RedisClient(redisUrl);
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
		notifyBugsnag("Failed to publish feedback update", toError(error));
		throw error;
	}
};

export const subscribeFeedbackUpdates = async (
	channel: string,
	callback: (data: FeedbackUpdate) => void,
) => {
	try {
		const redisUrl = getRedisUrl();
		const subscriber = new RedisClient(redisUrl);
		await subscriber.subscribe(channel, (message) => {
			if (!message) return;
			try {
				callback(JSON.parse(message));
			} catch (error) {
				notifyBugsnag(
					"Failed to parse feedback update message",
					toError(error),
				);
			}
		});
		return subscriber;
	} catch (error) {
		notifyBugsnag("Failed to subscribe to feedback updates:", toError(error));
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
		notifyBugsnag(
			"Failed to publish chapter completion update",
			toError(error),
		);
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
		const subscriber = new RedisClient(redisUrl);
		await subscriber.subscribe(
			chapterCompletionChannel(userId, chapterId),
			(message) => {
				if (!message) return;
				try {
					callback(JSON.parse(message));
				} catch (error) {
					notifyBugsnag(
						"Failed to parse chapter completion update message",
						toError(error),
					);
				}
			},
		);
		return subscriber;
	} catch (error) {
		notifyBugsnag(
			"Failed to subscribe to chapter completion updates:",
			toError(error),
		);
		throw error;
	}
};

const aluFeedbackChannel = (sessionId: number) => `alu-feedback:${sessionId}`;

export const publishAluFeedbackUpdate = async (data: AluFeedbackUpdate) => {
	try {
		const redis = getPublisher();
		await redis.publish(
			aluFeedbackChannel(data.sessionId),
			JSON.stringify(data),
		);
	} catch (error) {
		notifyBugsnag("Failed to publish ALU feedback update", toError(error));
		throw error;
	}
};

export const subscribeAluFeedbackUpdates = async (
	sessionId: number,
	callback: (data: AluFeedbackUpdate) => void,
) => {
	try {
		const redisUrl = getRedisUrl();
		const subscriber = new RedisClient(redisUrl);
		await subscriber.subscribe(aluFeedbackChannel(sessionId), (message) => {
			if (!message) return;
			try {
				callback(JSON.parse(message));
			} catch (error) {
				notifyBugsnag(
					"Failed to parse ALU feedback update message",
					toError(error),
				);
			}
		});
		return subscriber;
	} catch (error) {
		notifyBugsnag(
			"Failed to subscribe to ALU feedback updates:",
			toError(error),
		);
		throw error;
	}
};
