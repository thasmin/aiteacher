import { TRPCError } from "@trpc/server";
import * as z from "zod/v4";
import { notifyBugsnag } from "../../postgres/utils";
import db from "../lib/db/db";
import {
	getStripeClient,
	getSubscriptionCheckoutUrl,
	getTitleCheckoutUrl,
	isUserSubscribed,
} from "../lib/stripe";
import { authedProcedure } from "./common";
import { createTRPCRouter } from "./init";

export const billingRouter = createTRPCRouter({
	isSubscribed: authedProcedure.query(async ({ ctx: { session } }) => {
		return isUserSubscribed(session.userId);
	}),

	subscriptionUrl: authedProcedure
		.input(z.object({ returnToTitleSlug: z.string().optional() }))
		.mutation(async ({ input: { returnToTitleSlug }, ctx: { session } }) => {
			const url = await getSubscriptionCheckoutUrl(
				session.userId,
				returnToTitleSlug,
			);
			if (!url)
				throw new TRPCError({
					code: "INTERNAL_SERVER_ERROR",
					message: "Failed to create subscription checkout URL",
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

	titleCheckoutUrl: authedProcedure
		.input(z.object({ titleId: z.number() }))
		.mutation(async ({ input: { titleId }, ctx: { session } }) => {
			const result = await getTitleCheckoutUrl(session.userId, titleId);
			if (!result)
				throw new TRPCError({
					code: "INTERNAL_SERVER_ERROR",
					message: "Failed to create title checkout URL",
				});
			return result;
		}),
});
