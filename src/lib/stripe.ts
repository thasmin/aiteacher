import Stripe from "stripe";
import z from "zod";
import { logError, notifyBugsnag } from "../../postgres/utils";
import db from "./db/db";
import {
	getUserSubscription,
	saveSubscription,
	type SubscriptionData,
} from "./db/subscription";
import { saveTitlePurchase } from "./db/titlePurchase";

// Cache for subscription product information
let fullAccessProductCache: {
	productId: string;
	priceId: string;
	cachedAt: number;
} | null = null;

const CACHE_DURATION = 1000 * 60 * 60; // 1 hour in milliseconds

export const getStripeClient = () => {
	if (!process.env.STRIPE_SECRET_KEY)
		return notifyBugsnag("Missing Stripe secret key");
	return new Stripe(process.env.STRIPE_SECRET_KEY);
};

export const isUserSubscribed = async (userId: string) => {
	const stripe = getStripeClient();
	if (!stripe) return { isSubscribed: false };

	const user = await db
		.selectFrom("users")
		.select("stripeCustomerId")
		.where("id", "=", userId)
		.executeTakeFirst();

	const stripeCustomerId = user?.stripeCustomerId;
	if (!stripeCustomerId) return { isSubscribed: false };

	try {
		const subscription = await getUserSubscription(userId);
		if (subscription?.status === "active") {
			return {
				isSubscribed: true,
				subscription: {
					status: subscription.status,
					planType: subscription.planType,
					currentPeriodEnd: subscription.currentPeriodEnd,
				},
			};
		}

		await syncUserSubscriptions(userId, stripeCustomerId);
		const updatedSubscription = await getUserSubscription(userId);
		const isSubscribed = updatedSubscription?.status === "active";
		if (!isSubscribed) return { isSubscribed };
		return {
			isSubscribed,
			subscription: updatedSubscription
				? {
						status: updatedSubscription.status,
						planType: updatedSubscription.planType,
						currentPeriodEnd: updatedSubscription.currentPeriodEnd,
					}
				: undefined,
		};
	} catch (error) {
		notifyBugsnag("Error checking subscription status", error);
		return { isSubscribed: false };
	}
};

export const syncUserSubscriptions = async (
	userId: string,
	stripeCustomerId: string,
) => {
	const stripe = getStripeClient();
	if (!stripe) throw new Error("Stripe client initialization failed");

	try {
		const subscriptions = await stripe.subscriptions.list({
			customer: stripeCustomerId,
		});

		for (const subscription of subscriptions.data) {
			const planType =
				subscription.items.data[0]?.price.nickname ||
				subscription.items.data[0]?.price.id ||
				"unknown";

			const cpe = Math.max(
				...subscription.items.data.map((d) => d.current_period_end),
			);
			const subscriptionData: SubscriptionData = {
				userId,
				stripeSubscriptionId: subscription.id,
				planType,
				status: subscription.status,
				currentPeriodStart: new Date(subscription.start_date * 1000),
				currentPeriodEnd: new Date(cpe * 1000),
				cancellationDate: subscription.canceled_at
					? new Date(subscription.canceled_at * 1000)
					: null,
				paymentMethodId: subscription.default_payment_method as string,
			};

			await saveSubscription(subscriptionData);
		}
	} catch (error) {
		notifyBugsnag("Error syncing subscriptions", error);
		throw error;
	}
};

interface TitlePriceInfo {
	id: number;
	slug: string;
	name: string;
	price: number;
	currency: string;
	stripeProductId: string | null;
}

export const getTitlePriceInfo = async (
	titleId: number,
): Promise<TitlePriceInfo | null> => {
	return db
		.selectFrom("titles")
		.select(["id", "slug", "name", "price", "currency", "stripeProductId"])
		.where("id", "=", titleId)
		.executeTakeFirstOrThrow();
};

export const getTitleCheckoutUrl = async (userId: string, titleId: number) => {
	if (!process.env.STRIPE_SECRET_KEY)
		return notifyBugsnag("Missing Stripe secret key");

	const user = await db
		.selectFrom("users as u")
		.select(["u.email", "u.stripeCustomerId"])
		.where("id", "=", userId)
		.executeTakeFirstOrThrow();

	const titlePriceInfo = await getTitlePriceInfo(titleId);
	if (!titlePriceInfo)
		return notifyBugsnag(`titleId not available for purchase: ${titleId}`);

	const stripe = getStripeClient();
	if (!stripe) return null;

	let customerId = user.stripeCustomerId;
	if (!customerId) {
		try {
			customerId = await stripe.customers
				.search({ query: `email:"${user.email}"` })
				.then((data) => data.data[0]?.id);
		} catch (error) {
			logError("Error searching for customer:", error);
			return notifyBugsnag("Failed to search for Stripe customer", error);
		}
	}
	if (!customerId) {
		try {
			customerId = await stripe.customers
				.create({ email: user.email })
				.then((c) => c?.id);
		} catch (error) {
			logError("Error creating customer:", error);
			return notifyBugsnag("Failed to create Stripe customer", error);
		}
	}
	if (!customerId) return notifyBugsnag("Failed to create Stripe customer");

	if (!user.stripeCustomerId)
		await db
			.updateTable("users")
			.set({ stripeCustomerId: customerId })
			.where("id", "=", userId)
			.execute();

	const session = await stripe.checkout.sessions.create({
		customer: customerId,
		mode: "payment",
		ui_mode: "hosted",
		payment_method_types: ["card"],
		line_items: [
			{
				quantity: 1,
				price_data: {
					currency: titlePriceInfo.currency,
					product_data: { name: titlePriceInfo.name },
					unit_amount: titlePriceInfo.price,
				},
			},
		],
		metadata: {
			titleId: titleId.toString(),
			userId: userId.toString(),
		},
		success_url: `${process.env.WEBSITE_URL}/title/${titlePriceInfo.slug}?purchase=success`,
		cancel_url: `${process.env.WEBSITE_URL}/title/${titlePriceInfo.slug}?purchase=cancel`,
	});

	await saveTitlePurchase({
		userId,
		titleId,
		stripeCheckoutSessionId: session.id,
		amountPaid: titlePriceInfo.price,
		currency: titlePriceInfo.currency,
		status: "pending",
	});

	return session.url;
};

export const handleTitlePurchaseWebhookEvent = async (event: Stripe.Event) => {
	const stripe = getStripeClient();
	if (!stripe) throw new Error("Stripe client initialization failed");

	switch (event.type) {
		case "checkout.session.completed": {
			const session = event.data.object as Stripe.Checkout.Session;
			// Only process one-time payments, not subscriptions
			if (session.mode !== "payment") return;
			const metadata = z
				.object({
					titleId: z.string().regex(/^\d+$/),
					userId: z.string(),
				})
				.safeParse(session.metadata);
			if (!metadata.success) {
				notifyBugsnag(
					"Invalid metadata in checkout session",
					new Error(JSON.stringify(metadata.error.issues)),
				);
				return;
			}
			const { titleId, userId } = metadata.data;
			if (!titleId || !userId) {
				notifyBugsnag("Missing titleId or userId in session metadata");
				return;
			}

			const paymentIntentId =
				typeof session.payment_intent === "string"
					? session.payment_intent
					: session.payment_intent?.id;
			if (paymentIntentId) {
				await db
					.updateTable("titlePurchases")
					.set({
						status: "complete",
						stripePaymentIntentId: paymentIntentId,
					})
					.where("stripeCheckoutSessionId", "=", session.id)
					.execute();
			}
			break;
		}

		case "payment_intent.payment_failed": {
			const paymentIntent = event.data.object as Stripe.PaymentIntent;
			const sessions = await stripe.checkout.sessions.list({
				payment_intent: paymentIntent.id,
			});

			if (sessions.data.length > 0) {
				const session = sessions.data[0];
				await db
					.updateTable("titlePurchases")
					.set({
						status: "failed",
						stripePaymentIntentId: paymentIntent.id,
					})
					.where("stripeCheckoutSessionId", "=", session.id)
					.execute();
			}
			break;
		}

		case "customer.subscription.created": {
			const subscription = event.data.object as Stripe.Subscription;
			const customerId = subscription.customer;
			if (!customerId || typeof customerId !== "string")
				return notifyBugsnag("Invalid customer ID in subscription event");
			const userId = await db
				.selectFrom("users")
				.select("id")
				.where("stripeCustomerId", "=", customerId)
				.executeTakeFirst()
				.then((user) => user?.id);
			if (!userId)
				return notifyBugsnag(
					`No user found for Stripe customer ID: ${customerId}`,
				);
			const planType =
				subscription.items.data[0]?.price.nickname ||
				subscription.items.data[0]?.price.id ||
				"unknown";
			await saveSubscription({
				userId,
				stripeSubscriptionId: subscription.id,
				planType,
				status: subscription.status,
				currentPeriodStart: new Date(
					subscription.items.data[0]?.current_period_start * 1000,
				),
				currentPeriodEnd: new Date(
					subscription.items.data[0]?.current_period_end * 1000,
				),
				cancellationDate: null,
				paymentMethodId: subscription.default_payment_method as string,
			});
			break;
		}
	}
};

export const getFullAccessSubscriptionProduct = async (): Promise<{
	productId: string;
	priceId: string;
} | null> => {
	if (
		fullAccessProductCache &&
		Date.now() - fullAccessProductCache.cachedAt < CACHE_DURATION
	) {
		return {
			productId: fullAccessProductCache.productId,
			priceId: fullAccessProductCache.priceId,
		};
	}

	const stripe = getStripeClient();
	if (!stripe)
		return notifyBugsnag(
			"Failed to initialize Stripe client for subscription product",
		);

	try {
		const products = await stripe.products.list({
			active: true,
			limit: 100,
		});
		const fullAccessProduct = products.data.find((product) =>
			product.name.toLowerCase().includes("full access"),
		);
		if (!fullAccessProduct)
			return notifyBugsnag(
				"Full Access subscription product not found in Stripe",
			);

		const prices = await stripe.prices.list({
			product: fullAccessProduct.id,
			active: true,
			type: "recurring",
		});
		if (prices.data.length === 0)
			return notifyBugsnag(
				`No active recurring prices found for Full Access product: ${fullAccessProduct.id}`,
			);

		const price = prices.data[0];
		fullAccessProductCache = {
			productId: fullAccessProduct.id,
			priceId: price.id,
			cachedAt: Date.now(),
		};
		return {
			productId: fullAccessProduct.id,
			priceId: price.id,
		};
	} catch (error) {
		return notifyBugsnag(
			"Error fetching Full Access subscription product",
			error,
		);
	}
};

export const getSubscriptionCheckoutUrl = async (
	userId: string,
	returnToTitleSlug?: string,
) => {
	const stripe = getStripeClient();
	if (!stripe) return null;

	const user = await db
		.selectFrom("users as u")
		.select(["u.email", "u.stripeCustomerId"])
		.where("id", "=", userId)
		.executeTakeFirstOrThrow();

	const subscriptionProduct = await getFullAccessSubscriptionProduct();
	if (!subscriptionProduct)
		return notifyBugsnag("Failed to get Full Access subscription product");

	let customerId = user.stripeCustomerId;
	if (!customerId) {
		try {
			customerId = await stripe.customers
				.search({ query: `email:"${user.email}"` })
				.then((data) => data.data[0]?.id);
		} catch (error) {
			logError("Error searching for customer:", error);
			return notifyBugsnag("Failed to search for Stripe customer", error);
		}
	}
	if (!customerId) {
		try {
			customerId = await stripe.customers
				.create({ email: user.email })
				.then((c) => c?.id);
		} catch (error) {
			logError("Error creating customer:", error);
			return notifyBugsnag("Failed to create Stripe customer", error);
		}
	}
	if (!customerId) return notifyBugsnag("Failed to create Stripe customer");
	if (!user.stripeCustomerId) {
		await db
			.updateTable("users")
			.set({ stripeCustomerId: customerId })
			.where("id", "=", userId)
			.execute();
	}

	const successUrl = returnToTitleSlug
		? `${process.env.WEBSITE_URL}/title/${returnToTitleSlug}?purchase=success`
		: `${process.env.WEBSITE_URL}/titles?purchase=success`;
	const cancelUrl = returnToTitleSlug
		? `${process.env.WEBSITE_URL}/title/${returnToTitleSlug}?purchase=cancel`
		: `${process.env.WEBSITE_URL}/titles?purchase=cancel`;
	try {
		const session = await stripe.checkout.sessions.create({
			customer: customerId,
			mode: "subscription",
			ui_mode: "hosted",
			payment_method_types: ["card"],
			line_items: [{ quantity: 1, price: subscriptionProduct.priceId }],
			success_url: successUrl,
			cancel_url: cancelUrl,
		});
		return session.url;
	} catch (error) {
		return notifyBugsnag("Error creating subscription checkout session", error);
	}
};
