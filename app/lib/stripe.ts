import { Database } from "bun:sqlite";
import Stripe from "stripe";

// TODO: cache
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
	const customer = await stripe.customers.retrieve(user.stripeCustomerId, {
		expand: ["subscriptions"],
	});
	const subscriptions =
		// @ts-ignore
		customer.subscriptions as Stripe.ApiList<Stripe.Subscription>;
	return subscriptions.data.some((s) => s.status === "active");
};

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
	const price = await stripe.prices.retrieve("price_0QtsCTNr8ntSM9GQ72jiTpCm");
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
	db.exec("UPDATE users SET stripeCustomerId = ? WHERE rowid = ?", [
		customerId,
		userId,
	]);
	const session = await stripe.checkout.sessions.create({
		customer: customerId,
		mode: "subscription",
		ui_mode: "hosted",
		payment_method_types: ["card"],
		line_items: [
			{
				quantity: 1,
				price: price.id,
			},
		],
		success_url: "http://localhost:7332/payment/success",
		cancel_url: "https://localhost:7332/payment/cancel",
	});
	return session.url;
};
