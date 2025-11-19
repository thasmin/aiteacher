import { LoopsClient } from "loops";
import {
	log,
	logError,
	mailchimpLog,
	notifyBugsnag,
} from "../../postgres/utils";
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

	mailchimpLog(
		`[Loops] sendLoopsTransactionalEmail called for ${email}, template: ${transactionalId}`,
	);

	// Skip sending emails in test mode
	if (process.env.NODE_ENV === "test") {
		const msg = `[Loops] Skipping transactional email to ${email} (test mode)`;
		mailchimpLog(msg);
		return log(msg);
	}

	try {
		if (!process.env.LOOPS_API_KEY) {
			throw new Error("LOOPS_API_KEY environment variable is not set");
		}

		const loopsClient = getLoopsClient();

		mailchimpLog(
			`[Loops] Sending transactional email to ${email} with template ${transactionalId}`,
		);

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
		notifyBugsnag("Error sending transactional email via Loops", toError(error));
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
	mailchimpLog(`[Loops] subscribeToLoops called for ${options.email}`);
	mailchimpLog(`[Loops] NODE_ENV: ${process.env.NODE_ENV}`);

	// Only subscribe users in production
	if (process.env.NODE_ENV !== "production") {
		const msg = `[Loops] Skipping Loops sync for ${options.email} (not in production)`;
		mailchimpLog(msg);
		return log(msg);
	}

	try {
		if (!process.env.LOOPS_API_KEY) {
			throw new Error("LOOPS_API_KEY environment variable is not set");
		}

		const { email, name } = options;

		mailchimpLog(`[Loops] Calling Loops API to subscribe ${email}`);

		// Add or update contact
		const [firstName, ...lastNameParts] = (name || "").split(" ");
		const properties: Record<string, string> = {};

		if (firstName) {
			properties.firstName = firstName;
		}

		if (lastNameParts.length > 0) {
			properties.lastName = lastNameParts.join(" ");
		}

		const loopsClient = getLoopsClient();

		const contact = await loopsClient.findContact({
			email: email.toLowerCase(),
		});
		if (!contact) {
			await loopsClient.createContact({
				email: email.toLowerCase(),
				properties,
			});
			await loopsClient.sendEvent({
				email: email.toLowerCase(),
				eventName: "trigger-welcome-loop",
			});
			mailchimpLog(`[Loops] Created new contact for ${email}`);
		} else {
			await loopsClient.updateContact({
				email: email.toLowerCase(),
				properties,
			});
		}

		mailchimpLog(`[Loops] Successfully added/updated contact ${email}`);

		log(`Successfully subscribed ${email} to Loops`);
	} catch (error) {
		console.error(`[Loops] Error subscribing ${options.email}:`, error);
		notifyBugsnag("Error subscribing user to Loops", toError(error));
		// Don't throw - we don't want to fail user registration if Loops fails
	}
}
