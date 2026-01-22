import { TRPCError } from "@trpc/server";
import * as z from "zod/v4";
import { notifyBugsnag } from "../../postgres/utils";
import db from "../lib/db/db";
import { toError } from "../lib/errors";
import {
	convertPrice,
	getCurrencyFromLocale,
	getUsdExchangeRate,
} from "../lib/exchangeRates";
import { getFixedPrice, isSupportedCurrency } from "../lib/pricing";
import {
	getStripeClient,
	getSubscriptionCheckoutUrl,
	getTitleCheckoutUrl,
	isUserSubscribed,
} from "../lib/stripe";
import { authedProcedure } from "./common";
import { createTRPCRouter, publicProcedure } from "./init";

/**
 * Sanitizes error messages before returning to client
 * Removes sensitive internal error details
 */
function sanitizeErrorMessage(error: unknown): string {
	if (error instanceof Error) {
		const message = error.message.toLowerCase();
		// Don't expose Stripe API details, internal service issues, or secrets
		if (
			message.includes("stripe") ||
			message.includes("secret") ||
			message.includes("api") ||
			message.includes("database")
		) {
			return "An error occurred processing your request. Please try again later.";
		}
		return error.message;
	}
	return "An unknown error occurred";
}

/**
 * Gets or creates a Stripe customer for a user
 * Creates a new customer in Stripe if one doesn't exist
 */
async function getOrCreateStripeCustomer(
	userId: string,
	email: string,
	name?: string,
) {
	const stripe = getStripeClient();
	if (!stripe) {
		throw new TRPCError({
			code: "INTERNAL_SERVER_ERROR",
			message: "Billing service is temporarily unavailable",
		});
	}

	try {
		// Search for existing customer by email
		const existingCustomers = await stripe.customers.search({
			query: `email:"${email}"`,
		});

		if (existingCustomers.data.length > 0) {
			const customerId = existingCustomers.data[0].id;
			// Update user's Stripe customer ID in database
			await db
				.updateTable("users")
				.set({ stripeCustomerId: customerId })
				.where("id", "=", userId)
				.execute();
			return customerId;
		}

		// Create new customer in Stripe
		const newCustomer = await stripe.customers.create({
			email,
			name,
		});

		// Save customer ID to database
		await db
			.updateTable("users")
			.set({ stripeCustomerId: newCustomer.id })
			.where("id", "=", userId)
			.execute();

		return newCustomer.id;
	} catch (error) {
		notifyBugsnag("Error creating/fetching Stripe customer:", toError(error));
		throw new TRPCError({
			code: "INTERNAL_SERVER_ERROR",
			message:
				error instanceof Error
					? sanitizeErrorMessage(error)
					: "Failed to set up billing",
		});
	}
}

export const billingRouter = createTRPCRouter({
	/**
	 * Get the price of a title converted to the user's local currency
	 * Uses fixed prices when available, falls back to exchange rate conversion
	 */
	getLocalizedPrice: publicProcedure
		.input(
			z.object({
				titleId: z.number(),
				locale: z.string().optional(),
				currency: z.string().optional(),
			}),
		)
		.query(async ({ input: { titleId, locale, currency } }) => {
			const title = await db
				.selectFrom("titles")
				.select(["id", "name", "price", "currency"])
				.where("id", "=", titleId)
				.executeTakeFirst();

			if (!title) {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Title not found",
				});
			}

			// Determine target currency from input or locale
			const targetCurrency =
				currency || (locale ? getCurrencyFromLocale(locale) : title.currency);

			// Get USD exchange rate for comparison prices
			const usdRate = await getUsdExchangeRate(targetCurrency);

			// If same currency, no conversion needed
			if (targetCurrency.toUpperCase() === title.currency.toUpperCase()) {
				return {
					price: title.price,
					currency: title.currency.toUpperCase(),
					originalPrice: title.price,
					originalCurrency: title.currency.toUpperCase(),
					exchangeRate: 1,
					usdExchangeRate: usdRate ?? 1,
					isConverted: false,
					isFixedPrice: true,
				};
			}

			// Check for fixed price first (only for supported currencies)
			if (isSupportedCurrency(targetCurrency)) {
				const fixedPrice = await getFixedPrice(titleId, targetCurrency);
				if (fixedPrice) {
					return {
						price: fixedPrice.price,
						currency: fixedPrice.currency,
						originalPrice: fixedPrice.basePrice,
						originalCurrency: title.currency.toUpperCase(),
						exchangeRate: fixedPrice.exchangeRate,
						usdExchangeRate: usdRate ?? fixedPrice.exchangeRate,
						isConverted: true,
						isFixedPrice: true,
					};
				}
			}

			// Fall back to dynamic conversion for unsupported currencies or missing fixed prices
			const converted = await convertPrice(
				title.price,
				title.currency,
				targetCurrency,
			);

			if (!converted) {
				// If conversion fails, return original price
				return {
					price: title.price,
					currency: title.currency.toUpperCase(),
					originalPrice: title.price,
					originalCurrency: title.currency.toUpperCase(),
					exchangeRate: 1,
					usdExchangeRate: usdRate ?? 1,
					isConverted: false,
					isFixedPrice: false,
				};
			}

			return {
				price: converted.amount,
				currency: converted.currency,
				originalPrice: converted.originalAmount,
				originalCurrency: converted.originalCurrency,
				exchangeRate: converted.exchangeRate,
				usdExchangeRate: usdRate ?? converted.exchangeRate,
				isConverted: true,
				isFixedPrice: false,
			};
		}),

	isSubscribed: authedProcedure.query(async ({ ctx: { session } }) => {
		try {
			return await isUserSubscribed(session.userId);
		} catch (error) {
			notifyBugsnag("Error checking subscription status:", toError(error));
			// Return unsubscribed state on error rather than throwing
			// This prevents billing features from being unavailable due to temporary issues
			return { isSubscribed: false };
		}
	}),

	subscriptionUrl: authedProcedure
		.input(z.object({ returnToTitleSlug: z.string().optional() }))
		.mutation(async ({ input: { returnToTitleSlug }, ctx: { session } }) => {
			try {
				// Get user info
				const user = await db
					.selectFrom("users")
					.select(["id", "email", "name", "stripeCustomerId"])
					.where("id", "=", session.userId)
					.executeTakeFirst();

				if (!user) {
					notifyBugsnag(
						`User not found for subscription URL: ${session.userId}`,
					);
					throw new TRPCError({
						code: "INTERNAL_SERVER_ERROR",
						message: "User account not found",
					});
				}

				// Get or create Stripe customer if needed
				let stripeCustomerId = user.stripeCustomerId;
				if (!stripeCustomerId) {
					notifyBugsnag(
						`Creating Stripe customer for subscription, user: ${session.userId}`,
					);
					stripeCustomerId = await getOrCreateStripeCustomer(
						user.id,
						user.email,
						user.name ?? undefined,
					);
				}

				const url = await getSubscriptionCheckoutUrl(
					session.userId,
					returnToTitleSlug,
				);

				if (!url) {
					notifyBugsnag(
						`Failed to generate subscription checkout URL for user: ${session.userId}`,
					);
					throw new TRPCError({
						code: "INTERNAL_SERVER_ERROR",
						message:
							"Unable to create checkout session. Please try again or contact support.",
					});
				}

				return url;
			} catch (error) {
				// If it's already a TRPCError, re-throw it
				if (error instanceof TRPCError) {
					throw error;
				}

				notifyBugsnag(
					"Error creating subscription checkout URL:",
					toError(error),
				);
				throw new TRPCError({
					code: "INTERNAL_SERVER_ERROR",
					message: sanitizeErrorMessage(error),
				});
			}
		}),

	billingPortalUrl: authedProcedure.query(async ({ ctx: { session } }) => {
		try {
			const user = await db
				.selectFrom("users")
				.select(["id", "email", "name", "stripeCustomerId"])
				.where("id", "=", session.userId)
				.executeTakeFirst();

			if (!user) {
				notifyBugsnag(`User not found for billing portal: ${session.userId}`);
				throw new TRPCError({
					code: "INTERNAL_SERVER_ERROR",
					message: "User account not found",
				});
			}

			// Get or create Stripe customer if needed
			let stripeCustomerId = user.stripeCustomerId;
			if (!stripeCustomerId) {
				notifyBugsnag(
					`Creating Stripe customer for billing portal, user: ${session.userId}`,
				);
				stripeCustomerId = await getOrCreateStripeCustomer(
					user.id,
					user.email,
					user.name ?? undefined,
				);
			}

			const stripe = getStripeClient();
			if (!stripe) {
				notifyBugsnag(
					"Stripe client not available when creating billing portal",
				);
				throw new TRPCError({
					code: "INTERNAL_SERVER_ERROR",
					message: "Billing service is temporarily unavailable",
				});
			}

			const session_obj = await stripe.billingPortal.sessions.create({
				customer: stripeCustomerId,
				return_url: process.env.WEBSITE_URL,
			});

			if (!session_obj?.url) {
				notifyBugsnag(
					`Stripe billing portal session created but no URL returned for user: ${session.userId}`,
				);
				throw new TRPCError({
					code: "INTERNAL_SERVER_ERROR",
					message: "Failed to generate billing portal link",
				});
			}

			return session_obj.url;
		} catch (error) {
			// If it's already a TRPCError, re-throw it
			if (error instanceof TRPCError) {
				throw error;
			}

			notifyBugsnag("Error creating billing portal URL:", toError(error));

			// Differentiate between network/timeout errors and other errors
			const errorMessage = error instanceof Error ? error.message : "";
			if (
				errorMessage.includes("timeout") ||
				errorMessage.includes("ECONNREFUSED")
			) {
				throw new TRPCError({
					code: "INTERNAL_SERVER_ERROR",
					message:
						"Unable to reach billing service. Please try again in a moment.",
				});
			}

			throw new TRPCError({
				code: "INTERNAL_SERVER_ERROR",
				message: sanitizeErrorMessage(error),
			});
		}
	}),

	titleCheckoutUrl: authedProcedure
		.input(z.object({ titleId: z.number(), currency: z.string().optional() }))
		.mutation(async ({ input: { titleId, currency }, ctx: { session } }) => {
			try {
				// Validate title exists
				const title = await db
					.selectFrom("titles")
					.select(["id", "name"])
					.where("id", "=", titleId)
					.executeTakeFirst();

				if (!title) {
					throw new TRPCError({
						code: "NOT_FOUND",
						message: `Course with ID ${titleId} not found`,
					});
				}

				// Get user info
				const user = await db
					.selectFrom("users")
					.select(["id", "email", "name", "stripeCustomerId"])
					.where("id", "=", session.userId)
					.executeTakeFirst();

				if (!user) {
					notifyBugsnag(`User not found for title checkout: ${session.userId}`);
					throw new TRPCError({
						code: "INTERNAL_SERVER_ERROR",
						message: "User account not found",
					});
				}

				// Get or create Stripe customer if needed
				let stripeCustomerId = user.stripeCustomerId;
				if (!stripeCustomerId) {
					notifyBugsnag(
						`Creating Stripe customer for title checkout, user: ${session.userId}`,
					);
					stripeCustomerId = await getOrCreateStripeCustomer(
						user.id,
						user.email,
						user.name ?? undefined,
					);
				}

				const result = await getTitleCheckoutUrl(
					session.userId,
					titleId,
					currency,
				);

				if (!result) {
					notifyBugsnag(
						`Failed to generate title checkout URL for user: ${session.userId}, title: ${titleId}`,
					);
					throw new TRPCError({
						code: "INTERNAL_SERVER_ERROR",
						message: `Unable to create checkout for "${title.name}". Please try again or contact support.`,
					});
				}

				return result;
			} catch (error) {
				// If it's already a TRPCError, re-throw it
				if (error instanceof TRPCError) {
					throw error;
				}

				notifyBugsnag(
					`Error creating title checkout URL for title ${titleId}:`,
					toError(error),
				);
				throw new TRPCError({
					code: "INTERNAL_SERVER_ERROR",
					message: sanitizeErrorMessage(error),
				});
			}
		}),
});
