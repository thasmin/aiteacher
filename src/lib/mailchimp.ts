import mailchimp from "@mailchimp/mailchimp_marketing";
import { log, logError, notifyBugsnag } from "../../postgres/utils";

// Validate Mailchimp environment variables
if (!process.env.MAILCHIMP_API_KEY || !process.env.MAILCHIMP_AUDIENCE_ID) {
	logError(
		"Missing environment variables MAILCHIMP_API_KEY and/or MAILCHIMP_AUDIENCE_ID. " +
			"User subscriptions to Mailchimp will not work.",
	);
}

if (!process.env.MAILCHIMP_SERVER_PREFIX) {
	logError("MAILCHIMP_SERVER_PREFIX not set. Defaulting to 'us1'.");
}

// Initialize Mailchimp client
mailchimp.setConfig({
	apiKey: process.env.MAILCHIMP_API_KEY || "",
	server: process.env.MAILCHIMP_SERVER_PREFIX || "us1",
});

interface MailchimpSubscribeOptions {
	email: string;
	name?: string | null;
	tags?: string[];
}

/**
 * Hash email for Mailchimp using MD5 with Bun's crypto
 */
async function hashEmail(email: string): Promise<string> {
	return new Bun.CryptoHasher("md5").update(email.toLowerCase()).digest("utf8");
}

/**
 * Subscribe a user to Mailchimp audience with optional tags
 * Tags are used to track the source/campaign (e.g., "Knowledge Gap Guide")
 * Only subscribes in production environment
 */
export async function subscribeToMailchimp(
	options: MailchimpSubscribeOptions,
): Promise<void> {
	// Only subscribe users in production
	if (process.env.NODE_ENV !== "production") {
		log(
			`[Mailchimp] Skipping subscription for ${options.email} (NODE_ENV is not production)`,
		);
		return;
	}

	try {
		if (!process.env.MAILCHIMP_AUDIENCE_ID) {
			throw new Error("MAILCHIMP_AUDIENCE_ID environment variable is not set");
		}

		const audienceId = process.env.MAILCHIMP_AUDIENCE_ID;
		const { email, name, tags = [] } = options;

		// Add or update subscriber
		const [firstName, ...lastNameParts] = (name || "").split(" ");
		await mailchimp.lists.setListMember(audienceId, await hashEmail(email), {
			email_address: email.toLowerCase(),
			status: "subscribed",
			status_if_new: "subscribed",
			merge_fields: {
				FNAME: firstName || "",
				LNAME: lastNameParts.join(" ") || "",
			},
		});

		await addTagsToSubscriber(email, tags);

		log(`Successfully subscribed ${email} to Mailchimp audience`);
	} catch (error) {
		notifyBugsnag("Error subscribing user to Mailchimp", error);
		// Don't throw - we don't want to fail user registration if Mailchimp fails
	}
}

/**
 * Add tags to an existing Mailchimp subscriber
 */
async function addTagsToSubscriber(
	email: string,
	tags: string[],
): Promise<void> {
	try {
		if (!process.env.MAILCHIMP_AUDIENCE_ID) {
			throw new Error("MAILCHIMP_AUDIENCE_ID environment variable is not set");
		}

		const audienceId = process.env.MAILCHIMP_AUDIENCE_ID;

		// Add tags
		await mailchimp.lists.updateListMemberTags(
			audienceId,
			await hashEmail(email),
			{ tags: tags.map((tag) => ({ name: tag, status: "active" })) },
		);

		log(`Successfully added tags to ${email} in Mailchimp`);
	} catch (error) {
		notifyBugsnag("Error adding tags to Mailchimp subscriber", error);
	}
}
