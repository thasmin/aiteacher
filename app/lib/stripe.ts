import Stripe from "stripe";
import db from "./db/db";
import {
	type SubscriptionData,
	getUserSubscription,
	saveSubscription,
} from "./db/subscription";
import { saveTitlePurchase } from "./db/titlePurchase";

export const getStripeClient = () => {
	if (!process.env.STRIPE_SECRET_KEY) {
		console.error("Missing Stripe secret key");
		return null;
	}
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
		console.error("Error checking subscription status:", error);
		return { isSubscribed: false };
	}
};

export const getSubscriptionUrl = async (userId: string) => {
	if (!process.env.STRIPE_SECRET_KEY) {
		console.error("Missing Stripe secret key");
		return null;
	}

	const user = await db
		.selectFrom("users as u")
		.select(["u.email", "u.stripeCustomerId"])
		.where("id", "=", userId)
		.executeTakeFirstOrThrow();

	const stripe = getStripeClient();
	if (!stripe) return null;
	const price = await stripe.prices.retrieve("price_0QtsCTNr8ntSM9GQ72jiTpCm");
	if (!price) {
		console.error("Error retrieving price");
		return null;
	}
	let customerId = user.stripeCustomerId;
	if (!customerId)
		customerId = await stripe.customers
			.search({ query: `email:"${user.email}"` })
			.then((data) => data.data[0]?.id);
	if (!customerId) {
		customerId = await stripe.customers
			.create({ email: user.email })
			.then((c) => c?.id);
	}
	if (!customerId) throw new Error("Failed to create Stripe customer");
	await db
		.updateTable("users")
		.set({ stripeCustomerId: customerId })
		.where("id", "=", userId)
		.execute();
	const session = await stripe.checkout.sessions.create({
		customer: customerId,
		mode: "subscription",
		ui_mode: "hosted",
		payment_method_types: ["card"],
		line_items: [{ quantity: 1, price: price.id }],
		success_url: `${process.env.WEBSITE_URL}?stripe=success`,
		cancel_url: `${process.env.WEBSITE_URL}?stripe=cancel`,
	});
	return session.url;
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
		console.error("Error syncing subscriptions:", error);
		throw error;
	}
};

export interface TitlePriceInfo {
	id: number;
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
		.select(["id", "name", "price", "currency", "stripeProductId"])
		.where("id", "=", titleId)
		.executeTakeFirstOrThrow();
};

export const getTitleCheckoutUrl = async (userId: string, titleId: number) => {
	if (!process.env.STRIPE_SECRET_KEY) {
		console.error("Missing Stripe secret key");
		return null;
	}

	const user = await db
		.selectFrom("users as u")
		.select(["u.email", "u.stripeCustomerId"])
		.where("id", "=", userId)
		.executeTakeFirstOrThrow();

	const titlePriceInfo = await getTitlePriceInfo(titleId);
	if (!titlePriceInfo) {
		console.error("Invalid titleId or title not available for purchase");
		return null;
	}

	const stripe = getStripeClient();
	if (!stripe) return null;

	let customerId = user.stripeCustomerId;
	if (!customerId)
		customerId = await stripe.customers
			.search({ query: `email:"${user.email}"` })
			.then((data) => data.data[0]?.id);
	if (!customerId) {
		customerId = await stripe.customers
			.create({ email: user.email })
			.then((c) => c?.id);
	}
	if (!customerId) throw new Error("Failed to create Stripe customer");

	if (!user.stripeCustomerId) {
		await db
			.updateTable("users")
			.set({ stripeCustomerId: customerId })
			.where("id", "=", userId)
			.execute();
	}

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
					product_data: {
						name: titlePriceInfo.name,
					},
					unit_amount: titlePriceInfo.price,
				},
			},
		],
		metadata: {
			titleId: titleId.toString(),
			userId: userId.toString(),
		},
		success_url: `${process.env.WEBSITE_URL}/titles?purchase=success&titleId=${titleId}`,
		cancel_url: `${process.env.WEBSITE_URL}/titles?purchase=cancel&titleId=${titleId}`,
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
			const titleId = session.metadata?.titleId
				? Number.parseInt(session.metadata.titleId, 10)
				: null;
			const userId = session.metadata?.userId
				? Number.parseInt(session.metadata.userId, 10)
				: null;
			if (!titleId || !userId) {
				console.error("Missing titleId or userId in session metadata");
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
	}
};
