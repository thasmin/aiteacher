import { sql } from "kysely";
import { notifyBugsnag } from "../../postgres/utils";
import db from "./db/db";
import { subscribeToMailchimp } from "./mailchimp";

type AnalyticsEventType =
	| "chapter_completed"
	| "title_started"
	| "title_completed"
	| "lesson_started"
	| "lesson_completed"
	| "personalized_lesson_generated"
	| "flashcards_viewed"
	| "flashcards_reviewed"
	| "user_registered";

interface AnalyticsEventMetadata {
	chapterId?: number;
	titleId?: number;
	loId?: number | null;
	evalId?: number;
	score?: number;
	email?: string;
	name?: string;
	flashcardCount?: number;
	[key: string]: unknown;
}

interface AnalyticsTrigger {
	name: string;
	eventType: AnalyticsEventType;
	actionType: "subscribe_to_mailchimp";
	conditions?: {
		first_time?: boolean;
	};
	config: {
		tags?: string[];
		audience?: string;
	};
}

// Define triggers in code
const ANALYTICS_TRIGGERS: AnalyticsTrigger[] = [
	{
		name: "subscribe_new_user_to_mailchimp",
		eventType: "user_registered",
		actionType: "subscribe_to_mailchimp",
		config: {
			tags: ["Knowledge Gap Guide"],
		},
	},
];

export async function trackAnalytics(
	eventType: AnalyticsEventType,
	userId: string,
	metadata: AnalyticsEventMetadata = {},
): Promise<void> {
	try {
		const event = await db
			.insertInto("analyticsEvents")
			.values({
				eventType,
				userId,
				metadata: sql`${JSON.stringify(metadata)}::jsonb`,
			})
			.returning("id")
			.executeTakeFirstOrThrow();

		// In test environment, await processing and propagate errors for debugging
		if (process.env.NODE_ENV === "test" || process.env.VITEST) {
			await processEvent(event.id);
		} else {
			processEvent(event.id).catch((error) => {
				notifyBugsnag("Error processing analytics event", error);
			});
		}
	} catch (error) {
		// In test mode, throw errors so tests fail fast and we can debug
		if (process.env.NODE_ENV === "test" || process.env.VITEST) {
			throw error;
		}
		notifyBugsnag("Error tracking analytics event", error);
	}
}

async function processEvent(eventId: number): Promise<void> {
	const event = await db
		.selectFrom("analyticsEvents")
		.selectAll()
		.where("id", "=", eventId)
		.executeTakeFirstOrThrow();

	// Get triggers that match this event type
	const matchingTriggers = ANALYTICS_TRIGGERS.filter(
		(t) => t.eventType === event.eventType,
	);

	for (const trigger of matchingTriggers) {
		try {
			const shouldTrigger = await evaluateConditions(trigger.conditions, event);

			if (shouldTrigger) {
				await executeAction(event, trigger.actionType, trigger.config);
			}
		} catch (error) {
			notifyBugsnag(
				`Error processing trigger ${trigger.name} for event ${eventId}`,
				error,
			);
		}
	}

	await db
		.updateTable("analyticsEvents")
		.set({ processed: true })
		.where("id", "=", eventId)
		.execute();
}

async function evaluateConditions(
	conditions: AnalyticsTrigger["conditions"],
	event: {
		eventType: string;
		userId: string;
		metadata: unknown;
	},
): Promise<boolean> {
	if (!conditions) return true;

	if (conditions.first_time === true) {
		const metadata = event.metadata as AnalyticsEventMetadata;
		if (event.eventType === "chapter_completed" && metadata.chapterId) {
			const previousCompletions = await db
				.selectFrom("evaluations")
				.innerJoin(
					"learningObjectives",
					"evaluations.loId",
					"learningObjectives.id",
				)
				.innerJoin("chapters", "learningObjectives.chapterId", "chapters.id")
				.select("evaluations.id")
				.where("evaluations.userId", "=", event.userId)
				.where("evaluations.completedAt", "is not", null)
				.where("chapters.id", "!=", metadata.chapterId)
				.limit(1)
				.execute();

			return previousCompletions.length === 0;
		}
	}

	return true;
}

async function executeAction(
	event: {
		eventType: string;
		userId: string;
		metadata: unknown;
	},
	actionType: AnalyticsTrigger["actionType"],
	config: AnalyticsTrigger["config"],
): Promise<void> {
	if (actionType === "subscribe_to_mailchimp") {
		await subscribeUserToMailchimp(event, config);
	}
}

async function subscribeUserToMailchimp(
	event: {
		eventType: string;
		userId: string;
		metadata: unknown;
	},
	config: AnalyticsTrigger["config"],
): Promise<void> {
	const user = await db
		.selectFrom("users")
		.select(["email", "name"])
		.where("id", "=", event.userId)
		.executeTakeFirst();

	if (!user?.email) {
		throw new Error("User email not found");
	}

	const tags = config.tags || [];

	// Subscribe user to Mailchimp with tags
	await subscribeToMailchimp({ email: user.email, name: user.name, tags });
}
