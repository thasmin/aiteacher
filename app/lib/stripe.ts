import { sql } from "bun";
import Stripe from "stripe";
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

export const isUserSubscribed = async (userId: number) => {
	const stripe = getStripeClient();
	if (!stripe) return { isSubscribed: false };

	const users: { stripe_customer_id: string | null }[] =
		await sql`SELECT stripe_customer_id FROM users WHERE id = ${userId}`;
	const stripeCustomerId = users[0]?.stripe_customer_id;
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

export const getSubscriptionUrl = async (userId: number) => {
	if (!process.env.STRIPE_SECRET_KEY) {
		console.error("Missing Stripe secret key");
		return null;
	}

	const users: { email: string; stripe_customer_id: string | null }[] =
		await sql`SELECT u.email, u.stripe_customer_id FROM users u WHERE id = ${userId}`;
	if (!users[0]) {
		console.error("Invalid userId");
		return null;
	}

	const stripe = getStripeClient();
	if (!stripe) return null;
	const price = await stripe.prices.retrieve("price_0QtsCTNr8ntSM9GQ72jiTpCm");
	if (!price) {
		console.error("Error retrieving price");
		return null;
	}
	let customerId = users[0].stripe_customer_id;
	if (!customerId)
		customerId = await stripe.customers
			.search({ query: `email:"${users[0].email}"` })
			.then((data) => data.data[0]?.id);
	if (!customerId) {
		customerId = await stripe.customers
			.create({ email: users[0].email })
			.then((c) => c?.id);
	}
	if (!customerId) throw new Error("Failed to create Stripe customer");
	await sql`UPDATE users SET stripe_customer_id = ${customerId} WHERE id = ${userId}`;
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
	userId: number,
	stripeCustomerId: string,
) => {
	const stripe = getStripeClient();
	if (!stripe) throw new Error("Stripe client initialization failed");

	try {
		const subscriptions = await stripe.subscriptions.list({
			customer: stripeCustomerId,
			expand: ["data.default_payment_method"],
		});

		for (const subscription of subscriptions.data) {
			const planType =
				subscription.items.data[0]?.price.nickname ||
				subscription.items.data[0]?.price.id ||
				"unknown";

			let paymentMethodId: string | null = null;

			if (subscription.default_payment_method) {
				const paymentMethod =
					subscription.default_payment_method as Stripe.PaymentMethod;
				paymentMethodId = paymentMethod.id;
			}

			const subscriptionData: SubscriptionData = {
				userId,
				stripeSubscriptionId: subscription.id,
				planType,
				status: subscription.status,
				currentPeriodStart: new Date(subscription.current_period_start * 1000),
				currentPeriodEnd: new Date(subscription.current_period_end * 1000),
				cancellationDate: subscription.canceled_at
					? new Date(subscription.canceled_at * 1000)
					: null,
				paymentMethodId,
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
	stripeProductId: string;
}

export const getTitlePriceInfo = async (
	titleId: number,
): Promise<TitlePriceInfo | null> => {
	try {
		const titles = await sql`
			SELECT id, name, price, currency, stripe_product_id FROM titles WHERE id = ${titleId}
		`;
		if (titles.length === 0) return null;
		const title = titles[0];
		return {
			id: title.id,
			name: title.name,
			price: title.price || 0,
			currency: title.currency || "usd",
			stripeProductId: title.stripe_product_id || "",
		};
	} catch (error) {
		console.error("Error fetching title price info:", error);
		return null;
	}
};

export const getTitleCheckoutUrl = async (userId: number, titleId: number) => {
	if (!process.env.STRIPE_SECRET_KEY) {
		console.error("Missing Stripe secret key");
		return null;
	}

	const users: { email: string; stripe_customer_id: string | null }[] =
		await sql`SELECT u.email, u.stripe_customer_id FROM users u WHERE id = ${userId}`;
	if (!users[0]) {
		console.error("Invalid userId");
		return null;
	}

	const titlePriceInfo = await getTitlePriceInfo(titleId);
	if (!titlePriceInfo) {
		console.error("Invalid titleId or title not available for purchase");
		return null;
	}

	const stripe = getStripeClient();
	if (!stripe) return null;

	let customerId = users[0].stripe_customer_id;
	if (!customerId)
		customerId = await stripe.customers
			.search({ query: `email:"${users[0].email}"` })
			.then((data) => data.data[0]?.id);
	if (!customerId) {
		customerId = await stripe.customers
			.create({ email: users[0].email })
			.then((c) => c?.id);
	}
	if (!customerId) throw new Error("Failed to create Stripe customer");
	if (!users[0].stripe_customer_id) {
		await sql`UPDATE users SET stripe_customer_id = ${customerId} WHERE id = ${userId}`;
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
				await sql`
					UPDATE title_purchases SET
						status = 'complete',
						stripe_payment_intent_id = ${paymentIntentId}
					WHERE stripe_checkout_session_id = ${session.id}
				`;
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
				await sql`
					UPDATE title_purchases SET
						status = 'failed',
						stripe_payment_intent_id = ${paymentIntent.id}
					WHERE stripe_checkout_session_id = ${session.id}
				`;
			}
			break;
		}
	}
};
