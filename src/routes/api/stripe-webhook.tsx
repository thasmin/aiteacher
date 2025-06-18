import Bugsnag from "@bugsnag/js";
import { json } from "@tanstack/react-start";
import { createServerFileRoute } from "@tanstack/react-start/server";
import type Stripe from "stripe";
import {
	getStripeClient,
	handleTitlePurchaseWebhookEvent,
} from "../../lib/stripe";

export const ServerRoute = createServerFileRoute("/api/stripe-webhook").methods(
	{
		GET: () => {
			return json({ message: "Stripe webhook endpoint is active" });
		},

		POST: async ({ request }) => {
			try {
				const stripe = getStripeClient();
				if (!stripe) {
					Bugsnag.notify("Stripe client initialization failed");
					return json(
						{ error: "Stripe client initialization failed" },
						{ status: 500 },
					);
				}

				const body = await request.text();
				const signature = request.headers.get("stripe-signature");
				if (!signature) {
					Bugsnag.notify("Missing Stripe signature");
					return json({ error: "Missing Stripe signature" }, { status: 400 });
				}
				let event: Stripe.Event;
				try {
					event = stripe.webhooks.constructEvent(
						body,
						signature,
						process.env.STRIPE_WEBHOOK_SECRET || "",
					);
				} catch (err) {
					Bugsnag.notify(
						`Webhook signature verification failed: ${err instanceof Error ? err.message : "Unknown error"}`,
					);
					return json(
						{ error: "Webhook signature verification failed" },
						{ status: 400 },
					);
				}

				switch (event.type) {
					case "checkout.session.completed":
					case "payment_intent.payment_failed":
						await handleTitlePurchaseWebhookEvent(event);
						break;
				}

				return json({ received: true });
			} catch (error) {
				Bugsnag.notify("Error handling webhook:", error);
				return json(
					{
						error: `Error handling webhook: ${error instanceof Error ? error.message : "Unknown error"}`,
					},
					{ status: 500 },
				);
			}
		},
	},
);
