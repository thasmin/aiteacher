import Stripe from "stripe";
import { notifyBugsnag } from "../../postgres/utils";
import db from "./db/db";
import {
	getUserSubscription,
	type SubscriptionData,
	saveSubscription,
} from "./db/subscription";
import { saveTitlePurchase } from "./db/titlePurchase";
import { toError } from "./errors";
import { sendLoopsPurchaseEvent, subscribeToLoops } from "./loops";
import { getFixedPrice, isSupportedCurrency } from "./pricing";

let fullAccessProductCache: {
	productId: string;
	priceId: string;
	cachedAt: number;
} | null = null;

export const clearFullAccessProductCache = () => {
	fullAccessProductCache = null;
};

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
		notifyBugsnag("Error checking subscription status", toError(error));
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
		notifyBugsnag("Error syncing subscriptions", toError(error));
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

export const getTitleCheckoutUrl = async (
	userId: string,
	titleId: number,
	currency?: string,
) => {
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
			return notifyBugsnag(
				"Failed to search for Stripe customer",
				toError(error),
			);
		}
	}
	if (!customerId) {
		try {
			customerId = await stripe.customers
				.create({ email: user.email })
				.then((c) => c?.id);
		} catch (error) {
			return notifyBugsnag("Failed to create Stripe customer", toError(error));
		}
	}
	if (!customerId) return notifyBugsnag("Failed to create Stripe customer");

	if (!user.stripeCustomerId)
		await db
			.updateTable("users")
			.set({ stripeCustomerId: customerId })
			.where("id", "=", userId)
			.execute();

	// Determine checkout price and currency
	let checkoutPrice = titlePriceInfo.price;
	let checkoutCurrency = titlePriceInfo.currency;
	let useFixedPrice = false;

	// If a currency is specified and it's supported, try to get fixed price
	if (currency && isSupportedCurrency(currency)) {
		const fixedPrice = await getFixedPrice(titleId, currency);
		if (fixedPrice) {
			checkoutPrice = fixedPrice.price;
			checkoutCurrency = fixedPrice.currency;
			useFixedPrice = true;
		}
	}

	// Build checkout session options
	const checkoutOptions: Stripe.Checkout.SessionCreateParams = {
		customer: customerId,
		mode: "payment",
		ui_mode: "hosted",
		payment_method_types: ["card"],
		line_items: [
			{
				quantity: 1,
				price_data: {
					currency: checkoutCurrency,
					product_data: { name: titlePriceInfo.name },
					unit_amount: checkoutPrice,
				},
			},
		],
		automatic_tax: { enabled: true },
		customer_update: { address: "auto" },
		metadata: {
			titleId: titleId.toString(),
			userId: userId.toString(),
		},
		success_url: `${process.env.WEBSITE_URL}/thank-you?redirect=/certification/${titlePriceInfo.slug}`,
		cancel_url: `${process.env.WEBSITE_URL}/certification/${titlePriceInfo.slug}?purchase=cancel`,
	};

	// Only enable adaptive pricing when NOT using fixed prices
	// This allows Stripe to adjust for unsupported currencies
	if (!useFixedPrice) {
		checkoutOptions.adaptive_pricing = { enabled: true };
	}

	const session = await stripe.checkout.sessions.create(checkoutOptions);

	await saveTitlePurchase({
		userId,
		titleId,
		stripeCheckoutSessionId: session.id,
		amountPaid: checkoutPrice,
		currency: checkoutCurrency,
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

				// Subscribe user to Loops mailing list on successful purchase
				const customerId =
					typeof session.customer === "string"
						? session.customer
						: session.customer?.id;
				if (customerId) {
					const user = await db
						.selectFrom("users")
						.select(["id", "email", "name"])
						.where("stripeCustomerId", "=", customerId)
						.executeTakeFirst();
					if (user) {
						await subscribeToLoops({
							email: user.email,
							name: user.name,
							userId: user.id,
						});

						// Send purchase event to Loops
						const titleId = session.metadata?.titleId
							? Number.parseInt(session.metadata.titleId, 10)
							: undefined;
						const title = titleId
							? await db
									.selectFrom("titles")
									.select("name")
									.where("id", "=", titleId)
									.executeTakeFirst()
							: undefined;

						await sendLoopsPurchaseEvent({
							email: user.email,
							purchaseType: "title",
							titleId,
							titleName: title?.name,
							amountPaid: session.amount_total ?? undefined,
							currency: session.currency ?? undefined,
						});
					}
				}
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
			const user = await db
				.selectFrom("users")
				.select(["id", "email", "name"])
				.where("stripeCustomerId", "=", customerId)
				.executeTakeFirst();
			if (!user)
				return notifyBugsnag(
					`No user found for Stripe customer ID: ${customerId}`,
				);
			const planType =
				subscription.items.data[0]?.price.nickname ||
				subscription.items.data[0]?.price.id ||
				"unknown";
			await saveSubscription({
				userId: user.id,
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

			// Subscribe user to Loops mailing list
			await subscribeToLoops({
				email: user.email,
				name: user.name,
				userId: user.id,
			});

			// Send purchase event to Loops
			await sendLoopsPurchaseEvent({
				email: user.email,
				purchaseType: "subscription",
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
	if (!stripe) {
		notifyBugsnag(
			"Failed to initialize Stripe client for subscription product",
		);
		return null;
	}

	try {
		const products = await stripe.products.search({
			query: 'name:"Full Access"',
			expand: ["data.default_price"],
		});
		const fullAccessProduct = products.data[0];
		if (!fullAccessProduct) {
			notifyBugsnag("Full Access subscription product not found in Stripe");
			return null;
		}

		const price = fullAccessProduct.default_price;
		if (!price || typeof price === "string") {
			notifyBugsnag(
				"Full Access subscription product does not have a valid default price",
			);
			return null;
		}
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
			toError(error),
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
	if (!subscriptionProduct) {
		notifyBugsnag("Failed to get Full Access subscription product");
		return null;
	}

	let customerId = user.stripeCustomerId;
	if (!customerId) {
		try {
			customerId = await stripe.customers
				.search({ query: `email:"${user.email}"` })
				.then((data) => data.data[0]?.id);
		} catch (error) {
			return notifyBugsnag(
				"Failed to search for Stripe customer",
				toError(error),
			);
		}
	}
	if (!customerId) {
		try {
			customerId = await stripe.customers
				.create({ email: user.email })
				.then((c) => c?.id);
		} catch (error) {
			return notifyBugsnag("Failed to create Stripe customer", toError(error));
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
		? `${process.env.WEBSITE_URL}/thank-you?redirect=/certification/${returnToTitleSlug}`
		: `${process.env.WEBSITE_URL}/thank-you?redirect=/certifications`;
	const cancelUrl = returnToTitleSlug
		? `${process.env.WEBSITE_URL}/certification/${returnToTitleSlug}?purchase=cancel`
		: `${process.env.WEBSITE_URL}/certifications?purchase=cancel`;
	try {
		const session = await stripe.checkout.sessions.create({
			customer: customerId,
			mode: "subscription",
			ui_mode: "hosted",
			payment_method_types: ["card"],
			line_items: [{ quantity: 1, price: subscriptionProduct.priceId }],
			automatic_tax: { enabled: true },
			adaptive_pricing: { enabled: true },
			customer_update: { address: "auto" },
			success_url: successUrl,
			cancel_url: cancelUrl,
		});
		return session.url;
	} catch (error) {
		return notifyBugsnag(
			"Error creating subscription checkout session",
			toError(error),
		);
	}
};
