import { createServerFn } from "@tanstack/start";
import { Database } from "bun:sqlite";
import Stripe from "stripe";
import { getCookie } from "vinxi/http";
import { getUser } from "./utils";

export const loadUserSubscribed = createServerFn({ method: "GET" }).handler(
	() => {
		const user = getUser(getCookie("aitSession"));
		if (!user) return false;
		return isUserSubscribed(user.rowid);
	},
);

export const isUserSubscribed = async (userId: number) => {
	if (!process.env.STRIPE_SECRET_KEY) {
		console.error("Missing Stripe secret key");
		return false;
	}

	const db = new Database("data/aiteacher.db", { strict: true });
	db.exec("PRAGMA journal_mode = WAL;");
	const user = db
		.query<{ stripeCustomerId: string }, { userId: number }>(
			"SELECT stripeCustomerId FROM users WHERE rowid = :userId",
		)
		.get({ userId });
	if (!user) {
		console.error("Invalid userId");
		return false;
	}
	if (!user.stripeCustomerId) return false;

	const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
	const subscription = await stripe.subscriptions.search({
		query: `email:"${user.stripeCustomerId}"`,
	});
	return subscription.data.some((s) => s.status === "active");
};

export const loadSubscriptionUrl = createServerFn({ method: "GET" }).handler(
	() => {
		const user = getUser(getCookie("aitSession"));
		if (!user) return null;
		return getSubscriptionUrl(user.rowid);
	},
);
export const getSubscriptionUrl = async (userId: number) => {
	if (!process.env.STRIPE_SECRET_KEY) {
		console.error("Missing Stripe secret key");
		return null;
	}

	const db = new Database("data/aiteacher.db", { strict: true });
	db.exec("PRAGMA journal_mode = WAL;");
	const user = db
		.query<{ email: string; stripeCustomerId: string }, { userId: number }>(
			"SELECT u.email, u.stripeCustomerId FROM users u WHERE rowid = :userId",
		)
		.get({ userId });
	if (!user) {
		console.error("Invalid userId");
		return null;
	}

	const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
	let price = await stripe.prices.retrieve("price_monthly");
	if (!price) {
		price = await stripe.prices.create({
			unit_amount: 1000,
			currency: "usd",
			product_data: {
				name: "AI Teacher Monthly Subscription",
			},
		});
	}
	let customerId = user.stripeCustomerId;
	if (!customerId) {
		customerId = await stripe.customers.retrieve(user.email).then((c) => c?.id);
	}
	if (!customerId) {
		customerId = await stripe.customers
			.create({ email: user.email })
			.then((c) => c?.id);
		db.exec("UPDATE users SET stripe_customer_id = ? WHERE rowid = ?", [
			customerId,
			userId,
		]);
	}
	const session = await stripe.checkout.sessions.create({
		customer: customerId,
		mode: "subscription",
		ui_mode: "hosted",
		payment_method_types: ["card"],
		line_items: [
			{
				quantity: 1,
				price: "price_monthly",
			},
		],
		success_url: "http://localhost:7332/payment/success",
		cancel_url: "https://localhost:7332/payment/cancel",
	});
	return session.url;
};
