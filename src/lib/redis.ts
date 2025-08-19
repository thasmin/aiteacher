import Redis from "ioredis";
import { notifyBugsnag } from "../../postgres/utils";

const redisUrl = process.env.REDIS_URL;
if (!redisUrl) throw new Error("REDIS_URL environment variable is required");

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

const publisher = new Redis(redisUrl);

export const publishFeedbackUpdate = async (
	channel: string,
	data: FeedbackUpdate,
) => {
	try {
		await publisher.publish(channel, JSON.stringify(data));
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
