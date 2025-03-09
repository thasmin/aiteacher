import { sql } from "bun";
import Stripe from "stripe";

// TODO: cache
export const isUserSubscribed = async (userId: number) => {
	if (!process.env.STRIPE_SECRET_KEY) {
		console.error("Missing Stripe secret key");
		return { isSubscribed: false };
	}

	const users: { stripe_customer_id: string | null }[] =
		await sql`SELECT stripe_customer_id FROM users WHERE id = ${userId}`;
	if (!users[0]) {
		console.error("Invalid userId");
		return { isSubscribed: false };
	}
	if (!users[0].stripe_customer_id) return { isSubscribed: false };

	const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
	const subscriptions = await stripe.subscriptions.list({
		customer: users[0].stripe_customer_id,
		status: "active",
	});
	const session = await stripe.billingPortal.sessions.create({
		customer: users[0].stripe_customer_id,
		return_url: process.env.WEBSITE_URL,
	});
	return {
		isSubscribed: subscriptions.data.length > 0,
		billingPortalUrl: session.url,
	};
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

	const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
	const price = await stripe.prices.retrieve("price_0QtsCTNr8ntSM9GQ72jiTpCm");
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
