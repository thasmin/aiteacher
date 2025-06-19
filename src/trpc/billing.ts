import { TRPCError } from "@trpc/server";
import { notifyBugsnag } from "../../postgres/utils";
import db from "../lib/db/db";
import { getStripeClient, isUserSubscribed } from "../lib/stripe";
import { authedProcedure } from "./common";
import { createTRPCRouter } from "./init";

export const billingRouter = createTRPCRouter({
	isSubscribed: authedProcedure.query(async ({ ctx: { session } }) => {
		return isUserSubscribed(session.userId);
	}),

	subscriptionUrl: authedProcedure.query(async ({ ctx: { session } }) => {
		if (!process.env.STRIPE_SECRET_KEY)
			throw new TRPCError({
				code: "INTERNAL_SERVER_ERROR",
				message: "Stripe secret key is not set in environment variables",
			});

		const user = await db
			.selectFrom("users as u")
			.select(["u.email", "u.stripeCustomerId"])
			.where("id", "=", session.userId)
			.executeTakeFirstOrThrow();
		const stripe = getStripeClient();
		if (!stripe)
			throw new TRPCError({
				code: "INTERNAL_SERVER_ERROR",
				message: "Failed to initialize Stripe client",
			});
		const price = await stripe.prices.retrieve(
			"price_0QtsCTNr8ntSM9GQ72jiTpCm",
		);
		if (!price)
			throw new TRPCError({
				code: "INTERNAL_SERVER_ERROR",
				message: "Failed to retrieve price",
			});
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
			.where("id", "=", session.userId)
			.execute();
		const url = await stripe.checkout.sessions
			.create({
				customer: customerId,
				mode: "subscription",
				ui_mode: "hosted",
				payment_method_types: ["card"],
				line_items: [{ quantity: 1, price: price.id }],
				success_url: `${process.env.WEBSITE_URL}?stripe=success`,
				cancel_url: `${process.env.WEBSITE_URL}?stripe=cancel`,
			})
			.then((s) => s.url);
		if (!url)
			throw new TRPCError({
				code: "INTERNAL_SERVER_ERROR",
				message: "Failed to create checkout session URL",
			});
		return url;
	}),

	billingPortalUrl: authedProcedure.query(async ({ ctx: { session } }) => {
		const stripeCustomerId = await db
			.selectFrom("users")
			.select(["stripeCustomerId"])
			.where("id", "=", session.userId)
			.executeTakeFirstOrThrow()
			.then((user) => user.stripeCustomerId);
		if (!stripeCustomerId) {
			notifyBugsnag(`Stripe customer ID not found for user: ${session.userId}`);
			throw new TRPCError({
				code: "BAD_REQUEST",
				message: "Cannot find the user's Stripe customer ID",
			});
		}
		try {
			const stripe = getStripeClient();
			if (!stripe)
				throw new TRPCError({
					code: "INTERNAL_SERVER_ERROR",
					message: "Stripe client initialization failed",
				});
			return stripe.billingPortal.sessions
				.create({
					customer: stripeCustomerId,
					return_url: process.env.WEBSITE_URL,
				})
				.then((s) => s.url);
		} catch (error) {
			notifyBugsnag("Error creating billing portal URL:", error);
			throw new TRPCError({
				code: "INTERNAL_SERVER_ERROR",
				message:
					error instanceof Error ? error.message : "Unknown error occurred",
			});
		}
	}),
});
