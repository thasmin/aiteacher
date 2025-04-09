import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "vinxi/http";
import { z } from "zod";
import { getUserSubscription } from "./db/subscription";
import {
	getUserTitlePurchase,
	hasUserPurchasedTitle,
} from "./db/titlePurchase";
import {
	getStripeClient,
	getSubscriptionUrl,
	getTitleCheckoutUrl,
	getTitlePriceInfo,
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

export const checkTitlePurchase = createServerFn({ method: "GET" })
	.validator(z.object({ titleId: z.number() }))
	.handler(async ({ data: { titleId } }) => {
		const user = await getUser(getCookie("aitSession"));
		if (!user) return { purchased: false, error: "User not authenticated" };

		try {
			const subscriptionStatus = await isUserSubscribed(user.id);
			if (subscriptionStatus.isSubscribed)
				return { purchased: true, subscription: true };
			const purchased = await hasUserPurchasedTitle(user.id, titleId);
			return { purchased, subscription: false };
		} catch (error) {
			console.error("Error checking title purchase:", error);
			return {
				purchased: false,
				error:
					error instanceof Error ? error.message : "Unknown error occurred",
			};
		}
	});

export const getTitlePurchaseDetails = createServerFn({ method: "GET" })
	.validator(z.object({ titleId: z.number() }))
	.handler(async ({ data: { titleId } }) => {
		const user = await getUser(getCookie("aitSession"));
		if (!user) return { error: "User not authenticated" };

		try {
			const priceInfo = await getTitlePriceInfo(titleId);
			if (!priceInfo) return { error: "Title not available for purchase" };

			const purchase = await getUserTitlePurchase(user.id, titleId);
			return {
				title: {
					id: priceInfo.id,
					name: priceInfo.name,
					price: priceInfo.price / 100, // Convert cents to dollars for display
					currency: priceInfo.currency,
				},
				purchase: purchase
					? {
							status: purchase.status,
							purchasedAt: purchase.purchasedAt,
						}
					: null,
			};
		} catch (error) {
			console.error("Error getting title purchase details:", error);
			return {
				error:
					error instanceof Error ? error.message : "Unknown error occurred",
			};
		}
	});

export const createTitleCheckoutUrl = createServerFn({ method: "POST" })
	.validator(z.object({ titleId: z.number() }))
	.handler(async ({ data: { titleId } }) => {
		const user = await getUser(getCookie("aitSession"));
		if (!user) return { success: false, error: "User not authenticated" };

		try {
			const subscriptionStatus = await isUserSubscribed(user.id);
			if (subscriptionStatus.isSubscribed) {
				return {
					success: false,
					error:
						"You already have an active subscription that includes all titles",
				};
			}

			const purchased = await hasUserPurchasedTitle(user.id, titleId);
			if (purchased) {
				return {
					success: false,
					error: "You have already purchased this title",
				};
			}

			const url = await getTitleCheckoutUrl(user.id, titleId);
			if (!url) {
				return { success: false, error: "Failed to create checkout URL" };
			}

			return { success: true, url };
		} catch (error) {
			console.error("Error creating title checkout URL:", error);
			return {
				success: false,
				error:
					error instanceof Error ? error.message : "Unknown error occurred",
			};
		}
	});
