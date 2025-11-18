import { sql } from "kysely";
import { mailchimpLog, notifyBugsnag } from "../../postgres/utils";
import db from "./db/db";
import { subscribeToMailchimp } from "./mailchimp";
import { subscribeToLoops } from "./loops";
import { toError } from "./errors";

type AnalyticsEventType =
	| "chapter_completed"
	| "title_started"
	| "title_completed"
	| "lesson_started"
	| "lesson_completed"
	| "personalized_lesson_generated"
	| "flashcards_viewed"
	| "flashcards_reviewed"
	| "user_registered"
	| "user_login"
	| "lesson_viewed"
	| "page_scrolled"
	| "answer_selected"
	| "question_navigated"
	| "answers_submitted"
	| "feedback_viewed"
	| "paywall_displayed"
	| "paywall_subscribe_clicked"
	| "paywall_purchase_clicked";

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
	{
		name: "sync_user_on_login_to_mailchimp",
		eventType: "user_login",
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
		mailchimpLog(
			`[Analytics] Tracking event: ${eventType} for user ${userId}`,
			metadata,
		);
		const event = await db
			.insertInto("analyticsEvents")
			.values({
				eventType,
				userId,
				metadata: sql`${JSON.stringify(metadata)}::jsonb`,
			})
			.returning("id")
			.executeTakeFirstOrThrow();

		mailchimpLog(`[Analytics] Event created with ID: ${event.id}`);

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
		notifyBugsnag("Error tracking analytics event", toError(error));
	}
}

async function processEvent(eventId: number): Promise<void> {
	mailchimpLog(`[Analytics] Processing event ${eventId}`);
	const event = await db
		.selectFrom("analyticsEvents")
		.selectAll()
		.where("id", "=", eventId)
		.executeTakeFirstOrThrow();

	mailchimpLog(
		`[Analytics] Event type: ${event.eventType}, User: ${event.userId}`,
	);

	// Get triggers that match this event type
	const matchingTriggers = ANALYTICS_TRIGGERS.filter(
		(t) => t.eventType === event.eventType,
	);

	mailchimpLog(
		`[Analytics] Found ${matchingTriggers.length} matching triggers:`,
		matchingTriggers.map((t) => t.name),
	);

	for (const trigger of matchingTriggers) {
		try {
			mailchimpLog(`[Analytics] Executing trigger: ${trigger.name}`);
			await executeAction(event, trigger.actionType, trigger.config);
		} catch (error) {
			console.error(
				`[Analytics] Error processing trigger ${trigger.name}:`,
				error,
			);
			notifyBugsnag(
				`Error processing trigger ${trigger.name} for event ${eventId}`,
				toError(error),
			);
		}
	}

	await db
		.updateTable("analyticsEvents")
		.set({ processed: true })
		.where("id", "=", eventId)
		.execute();

	mailchimpLog(`[Analytics] Event ${eventId} marked as processed`);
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
	mailchimpLog(
		`[Analytics] Attempting to subscribe user ${event.userId} to Mailchimp`,
	);
	const user = await db
		.selectFrom("users")
		.select(["email", "name"])
		.where("id", "=", event.userId)
		.executeTakeFirst();

	if (!user?.email) {
		console.error(`[Analytics] User ${event.userId} has no email address`);
		throw new Error("User email not found");
	}

	const tags = config.tags || [];

	mailchimpLog(
		`[Analytics] Calling subscribeToMailchimp for ${user.email} with tags:`,
		tags,
	);

	// Subscribe user to Mailchimp with tags
	await subscribeToMailchimp({ email: user.email, name: user.name, tags });

	mailchimpLog(
		`[Analytics] Calling subscribeToLoops for ${user.email}`,
	);

	// Subscribe user to Loops
	await subscribeToLoops({ email: user.email, name: user.name });
}
