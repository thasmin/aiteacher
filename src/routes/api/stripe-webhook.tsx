import { createFileRoute } from "@tanstack/react-router";
import { json } from "@tanstack/react-start";
import type Stripe from "stripe";
import { notifyBugsnag } from "../../../postgres/utils";
import {
	getStripeClient,
	handleTitlePurchaseWebhookEvent,
} from "../../lib/stripe";
import { toError } from "../../lib/errors";

export const Route = createFileRoute("/api/stripe-webhook")({
	server: {
		handlers: {
			GET: () => {
				return json({ message: "Stripe webhook endpoint is active" });
			},

			POST: async ({ request }) => {
				try {
					const stripe = getStripeClient();
					if (!stripe) {
						notifyBugsnag("Stripe client initialization failed");
						return json(
							{ error: "Stripe client initialization failed" },
							{ status: 500 },
						);
					}

					const body = await request.text();
					const signature = request.headers.get("stripe-signature");
					if (!signature) {
						notifyBugsnag("Missing Stripe signature");
						return json({ error: "Missing Stripe signature" }, { status: 400 });
					}
					let event: Stripe.Event;
					try {
						event = stripe.webhooks.constructEvent(
							body,
							signature,
							process.env.STRIPE_WEBHOOK_SECRET || "",
						);
					} catch (error) {
						notifyBugsnag(
							"Webhook signature verification failed",
							toError(error),
						);
						return json(
							{ error: "Webhook signature verification failed" },
							{ status: 400 },
						);
					}

					switch (event.type) {
						case "checkout.session.completed":
						case "customer.subscription.created":
						case "payment_intent.payment_failed":
							await handleTitlePurchaseWebhookEvent(event);
							break;
					}

					return json({ received: true });
				} catch (error) {
					notifyBugsnag("Error handling webhook:", toError(error));
					return json(
						{
							error: `Error handling webhook: ${error instanceof Error ? error.message : "Unknown error"}`,
						},
						{ status: 500 },
					);
				}
			},
		},
	},
});
