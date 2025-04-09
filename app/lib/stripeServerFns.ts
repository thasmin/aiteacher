import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "vinxi/http";
import { getUserSubscription } from "./db/subscription";
import {
	getStripeClient,
	getSubscriptionUrl,
	isUserSubscribed,
	syncUserSubscriptions,
} from "./stripe";
import { getUser } from "./utils";

export const loadUserSubscribed = createServerFn({ method: "GET" }).handler(
	async () => {
		const user = await getUser(getCookie("aitSession"));
		if (!user) return null;
		return isUserSubscribed(user.id);
	},
);

export const loadSubscriptionUrl = createServerFn({ method: "GET" }).handler(
	async () => {
		const user = await getUser(getCookie("aitSession"));
		if (!user) return null;
		return getSubscriptionUrl(user.id);
	},
);

export const loadUserSubscriptionDetails = createServerFn({
	method: "GET",
}).handler(async () => {
	const user = await getUser(getCookie("aitSession"));
	if (!user) return null;
	return getUserSubscription(user.id);
});

export const syncSubscription = createServerFn({ method: "POST" }).handler(
	async () => {
		const user = await getUser(getCookie("aitSession"));
		if (!user) return { success: false, error: "User not authenticated" };
		if (!user.stripe_customer_id)
			return { success: false, error: "No Stripe customer ID found" };

		try {
			await syncUserSubscriptions(user.id, user.stripe_customer_id);
			return { success: true };
		} catch (error) {
			console.error("Error syncing subscription:", error);
			return {
				success: false,
				error:
					error instanceof Error ? error.message : "Unknown error occurred",
			};
		}
	},
);

export const createBillingPortalUrl = createServerFn({
	method: "POST",
}).handler(async () => {
	const user = await getUser(getCookie("aitSession"));
	if (!user) return { success: false, error: "User not authenticated" };
	if (!user.stripe_customer_id)
		return { success: false, error: "No Stripe customer ID found" };

	try {
		const stripe = getStripeClient();
		if (!stripe) throw new Error("Stripe client initialization failed");
		const session = await stripe.billingPortal.sessions.create({
			customer: user.stripe_customer_id,
			return_url: process.env.WEBSITE_URL,
		});
		return { success: true, url: session.url };
	} catch (error) {
		console.error("Error creating billing portal URL:", error);
		return {
			success: false,
			error: error instanceof Error ? error.message : "Unknown error occurred",
		};
	}
});
