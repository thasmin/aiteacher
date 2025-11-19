import { LoopsClient } from "loops";
import { log, logError, notifyBugsnag } from "../../postgres/utils";
import db from "./db/db";
import { toError } from "./errors";

// Validate Loops environment variables (skip warnings in test mode)
if (process.env.NODE_ENV !== "test") {
	if (!process.env.LOOPS_API_KEY) {
		logError(
			"Missing environment variable LOOPS_API_KEY. " +
				"User subscriptions to Loops will not work.",
		);
	}
}

// Initialize Loops client lazily to handle missing API key
let loops: LoopsClient | null = null;

function getLoopsClient(): LoopsClient {
	if (!loops && process.env.LOOPS_API_KEY) {
		loops = new LoopsClient(process.env.LOOPS_API_KEY);
	}
	if (!loops) {
		throw new Error("LOOPS_API_KEY environment variable is not set");
	}
	return loops;
}

interface LoopsSubscribeOptions {
	email: string;
	name?: string | null;
	userId: string; // Used to check for subscriptions/purchases
}

interface LoopsTransactionalEmailOptions {
	email: string;
	transactionalId: string;
	dataVariables?: Record<string, string | number>;
}

/**
 * Send a transactional email via Loops
 * Sends in all environments (including test/development) unless explicitly disabled
 */
export async function sendLoopsTransactionalEmail(
	options: LoopsTransactionalEmailOptions,
): Promise<void> {
	const { email, transactionalId, dataVariables } = options;

	// Skip sending emails in test mode
	if (process.env.NODE_ENV === "test") {
		const msg = `[Loops] Skipping transactional email to ${email} (test mode)`;
		return log(msg);
	}

	try {
		if (!process.env.LOOPS_API_KEY) {
			throw new Error("LOOPS_API_KEY environment variable is not set");
		}

		const loopsClient = getLoopsClient();

		await loopsClient.sendTransactionalEmail({
			email: email.toLowerCase(),
			transactionalId,
			dataVariables,
		});

		log(
			`Successfully sent transactional email (${transactionalId}) to ${email}`,
		);
	} catch (error) {
		console.error(
			`[Loops] Error sending transactional email to ${email}:`,
			error,
		);
		notifyBugsnag(
			"Error sending transactional email via Loops",
			toError(error),
		);
		// Re-throw so caller knows the email failed to send
		throw error;
	}
}

/**
 * Subscribe a user to Loops with optional name
 * Only subscribes in production environment
 */
export async function subscribeToLoops(
	options: LoopsSubscribeOptions,
): Promise<void> {
	// Only subscribe users in production
	if (process.env.NODE_ENV !== "production") {
		const msg = `[Loops] Skipping Loops sync for ${options.email} (not in production)`;
		return log(msg);
	}

	try {
		if (!process.env.LOOPS_API_KEY) {
			throw new Error("LOOPS_API_KEY environment variable is not set");
		}

		const { email, name, userId } = options;

		// Check if user has active subscription or title purchase
		const hasActiveSubscription = await db
			.selectFrom("subscriptions")
			.select("id")
			.where("userId", "=", userId)
			.where("status", "=", "active")
			.executeTakeFirst();

		const hasTitlePurchase = await db
			.selectFrom("titlePurchases")
			.select("id")
			.where("userId", "=", userId)
			.where("status", "=", "complete")
			.executeTakeFirst();

		const hasPurchased = !!(hasActiveSubscription || hasTitlePurchase);

		// Add or update contact
		const [firstName, ...lastNameParts] = (name || "").split(" ");
		const properties: Record<string, string> = {};

		if (firstName) {
			properties.firstName = firstName;
		}

		if (lastNameParts.length > 0) {
			properties.lastName = lastNameParts.join(" ");
		}

		// Only set hasSubscribed for paying customers
		if (hasPurchased) {
			properties.hasSubscribed = "true";
		}

		const loopsClient = getLoopsClient();

		const contacts = await loopsClient.findContact({
			email: email.toLowerCase(),
		});
		if (contacts.length === 0) {
			// New contact - create contact
			await loopsClient.createContact({
				email: email.toLowerCase(),
				properties,
			});
			// Send subscribed event only for paying customers
			if (hasPurchased) {
				await loopsClient.sendEvent({
					email: email.toLowerCase(),
					eventName: "subscribed",
				});
			}
			// Always send welcome loop for new contacts
			await loopsClient.sendEvent({
				email: email.toLowerCase(),
				eventName: "trigger-welcome-loop",
			});
		} else {
			// Existing contact - update properties
			await loopsClient.updateContact({
				email: email.toLowerCase(),
				properties,
			});
		}

		log(`Successfully subscribed ${email} to Loops`);
	} catch (error) {
		console.error(`[Loops] Error subscribing ${options.email}:`, error);
		notifyBugsnag("Error subscribing user to Loops", toError(error));
		// Don't throw - we don't want to fail user registration if Loops fails
	}
}
