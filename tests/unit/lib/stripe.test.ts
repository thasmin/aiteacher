import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	clearFullAccessProductCache,
	getFullAccessSubscriptionProduct,
	getStripeClient,
	getSubscriptionCheckoutUrl,
	getTitleCheckoutUrl,
	getTitlePriceInfo,
	handleTitlePurchaseWebhookEvent,
	isUserSubscribed,
	syncUserSubscriptions,
} from "../../../src/lib/stripe";
import { createTestTitle, createTestUser } from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { testDb } from "../../db/test-db";

const mockStripe = {
	subscriptions: { list: vi.fn() },
	customers: { search: vi.fn(), create: vi.fn() },
	checkout: {
		sessions: { create: vi.fn(), list: vi.fn() },
	},
	products: { list: vi.fn(), search: vi.fn() },
	prices: { list: vi.fn() },
};
vi.mock("stripe", () => {
	return {
		default: vi.fn(function (this: any, _apiKey?: string) {
			return mockStripe;
		}),
	};
});

vi.mock("../../../src/lib/db/subscription", () => ({
	getUserSubscription: vi.fn(),
	saveSubscription: vi.fn(),
}));
vi.mock("../../../src/lib/db/titlePurchase", () => ({
	saveTitlePurchase: vi.fn(),
}));

import { notifyBugsnag } from "../../../postgres/utils";
import {
	getUserSubscription,
	saveSubscription,
} from "../../../src/lib/db/subscription";

describe("Stripe Integration", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(() => {
		vi.clearAllMocks();
		process.env.STRIPE_SECRET_KEY = "sk_test_123";
		// Clear the cache before each test
		clearFullAccessProductCache();
	});

	describe("getStripeClient", () => {
		it("should return Stripe client when secret key is provided", () => {
			const client = getStripeClient();
			expect(client).toBeDefined();
		});

		it("should return falsy and notify Bugsnag when secret key is missing", () => {
			delete process.env.STRIPE_SECRET_KEY;
			const client = getStripeClient();
			expect(client).toBeFalsy();
			expect(notifyBugsnag).toHaveBeenCalledWith("Missing Stripe secret key");
		});

		it("should return falsy when secret key is empty string", () => {
			process.env.STRIPE_SECRET_KEY = "";
			const client = getStripeClient();
			expect(client).toBeFalsy();
			expect(notifyBugsnag).toHaveBeenCalledWith("Missing Stripe secret key");
		});
	});

	describe("isUserSubscribed", () => {
		it("should return false when Stripe client is not available", async () => {
			delete process.env.STRIPE_SECRET_KEY;
			const result = await isUserSubscribed("user-123");
			expect(result).toEqual({ isSubscribed: false });
		});

		it("should return false when user has no Stripe customer ID", async () => {
			const user = await createTestUser();
			await testDb
				.updateTable("users")
				.set({ stripeCustomerId: "" })
				.where("id", "=", user.id)
				.execute();
			const result = await isUserSubscribed(user.id);
			expect(result).toEqual({ isSubscribed: false });
		});

		it("should return true when user has active subscription in database", async () => {
			const user = await createTestUser({
				stripeCustomerId: "cus_test123",
			});

			const mockDate = new Date();
			vi.mocked(getUserSubscription).mockResolvedValue({
				id: 1,
				userId: user.id,
				stripeSubscriptionId: "sub_test123",
				planType: "monthly",
				status: "active",
				currentPeriodStart: mockDate,
				currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
				cancellationDate: null,
				paymentMethodId: "pm_test123",
				createdAt: mockDate as any,
				updatedAt: mockDate as any,
			});

			const result = await isUserSubscribed(user.id);

			expect(result.isSubscribed).toBe(true);
			expect(result.subscription).toEqual({
				status: "active",
				planType: "monthly",
				currentPeriodEnd: expect.any(Date),
			});
		});

		it("should sync subscriptions and return updated status when database subscription is not active", async () => {
			const user = await createTestUser({
				stripeCustomerId: "cus_test123",
			});

			const mockDate = new Date();
			vi.mocked(getUserSubscription)
				.mockResolvedValueOnce({
					id: 1,
					userId: user.id,
					stripeSubscriptionId: "sub_test123",
					planType: "monthly",
					status: "canceled",
					currentPeriodStart: mockDate,
					currentPeriodEnd: mockDate,
					cancellationDate: mockDate,
					paymentMethodId: "pm_test123",
					createdAt: mockDate as any,
					updatedAt: mockDate as any,
				})
				.mockResolvedValueOnce({
					id: 1,
					userId: user.id,
					stripeSubscriptionId: "sub_test123",
					planType: "monthly",
					status: "active",
					currentPeriodStart: mockDate,
					currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
					cancellationDate: null,
					paymentMethodId: "pm_test123",
					createdAt: mockDate as any,
					updatedAt: mockDate as any,
				});

			mockStripe.subscriptions.list.mockResolvedValue({
				data: [
					{
						id: "sub_test123",
						status: "active",
						start_date: Math.floor(Date.now() / 1000),
						items: {
							data: [
								{
									price: { nickname: "monthly", id: "price_123" },
									current_period_end: Math.floor(
										(Date.now() + 30 * 24 * 60 * 60 * 1000) / 1000,
									),
								},
							],
						},
						canceled_at: null,
						default_payment_method: "pm_test123",
					},
				],
			});

			const result = await isUserSubscribed(user.id);

			expect(result.isSubscribed).toBe(true);
			expect(result.subscription).toEqual({
				status: "active",
				planType: "monthly",
				currentPeriodEnd: expect.any(Date),
			});
		});

		it("should handle errors and return false", async () => {
			const user = await createTestUser({
				stripeCustomerId: "cus_test123",
			});

			vi.mocked(getUserSubscription).mockRejectedValue(
				new Error("Database error"),
			);

			const result = await isUserSubscribed(user.id);

			expect(result).toEqual({ isSubscribed: false });
			expect(notifyBugsnag).toHaveBeenCalledWith(
				"Error checking subscription status",
				expect.any(Error),
			);
		});
	});

	describe("syncUserSubscriptions", () => {
		it("should throw error when Stripe client is not available", async () => {
			delete process.env.STRIPE_SECRET_KEY;
			await expect(
				syncUserSubscriptions("user-123", "cus_test123"),
			).rejects.toThrow("Stripe client initialization failed");
		});

		it("should sync subscription data from Stripe", async () => {
			const userId = "user-123";
			const stripeCustomerId = "cus_test123";

			mockStripe.subscriptions.list.mockResolvedValue({
				data: [
					{
						id: "sub_test123",
						status: "active",
						start_date: Math.floor(Date.now() / 1000),
						items: {
							data: [
								{
									price: { nickname: "monthly", id: "price_123" },
									current_period_end: Math.floor(
										(Date.now() + 30 * 24 * 60 * 60 * 1000) / 1000,
									),
								},
							],
						},
						canceled_at: null,
						default_payment_method: "pm_test123",
					},
				],
			});

			await syncUserSubscriptions(userId, stripeCustomerId);

			expect(mockStripe.subscriptions.list).toHaveBeenCalledWith({
				customer: stripeCustomerId,
			});
			expect(saveSubscription).toHaveBeenCalledWith({
				userId,
				stripeSubscriptionId: "sub_test123",
				planType: "monthly",
				status: "active",
				currentPeriodStart: expect.any(Date),
				currentPeriodEnd: expect.any(Date),
				cancellationDate: null,
				paymentMethodId: "pm_test123",
			});
		});

		it("should handle subscription with cancellation date", async () => {
			const userId = "user-123";
			const stripeCustomerId = "cus_test123";
			const canceledAt = Math.floor(Date.now() / 1000);

			mockStripe.subscriptions.list.mockResolvedValue({
				data: [
					{
						id: "sub_test123",
						status: "canceled",
						start_date: Math.floor(Date.now() / 1000),
						items: {
							data: [
								{
									price: { nickname: "yearly", id: "price_456" },
									current_period_end: Math.floor(
										(Date.now() + 365 * 24 * 60 * 60 * 1000) / 1000,
									),
								},
							],
						},
						canceled_at: canceledAt,
						default_payment_method: "pm_test456",
					},
				],
			});

			await syncUserSubscriptions(userId, stripeCustomerId);

			expect(saveSubscription).toHaveBeenCalledWith({
				userId,
				stripeSubscriptionId: "sub_test123",
				planType: "yearly",
				status: "canceled",
				currentPeriodStart: expect.any(Date),
				currentPeriodEnd: expect.any(Date),
				cancellationDate: new Date(canceledAt * 1000),
				paymentMethodId: "pm_test456",
			});
		});

		it("should handle multiple subscriptions", async () => {
			const userId = "user-123";
			const stripeCustomerId = "cus_test123";

			mockStripe.subscriptions.list.mockResolvedValue({
				data: [
					{
						id: "sub_test123",
						status: "active",
						start_date: Math.floor(Date.now() / 1000),
						items: {
							data: [
								{
									price: { nickname: "monthly", id: "price_123" },
									current_period_end: Math.floor(
										(Date.now() + 30 * 24 * 60 * 60 * 1000) / 1000,
									),
								},
							],
						},
						canceled_at: null,
						default_payment_method: "pm_test123",
					},
					{
						id: "sub_test456",
						status: "canceled",
						start_date: Math.floor(Date.now() / 1000),
						items: {
							data: [
								{
									price: { nickname: "yearly", id: "price_456" },
									current_period_end: Math.floor(
										(Date.now() + 365 * 24 * 60 * 60 * 1000) / 1000,
									),
								},
							],
						},
						canceled_at: Math.floor(Date.now() / 1000),
						default_payment_method: "pm_test456",
					},
				],
			});

			await syncUserSubscriptions(userId, stripeCustomerId);

			expect(saveSubscription).toHaveBeenCalledTimes(2);
		});

		it("should handle errors and notify Bugsnag", async () => {
			const userId = "user-123";
			const stripeCustomerId = "cus_test123";

			mockStripe.subscriptions.list.mockRejectedValue(
				new Error("Stripe API error"),
			);

			await syncUserSubscriptions(userId, stripeCustomerId);

			expect(notifyBugsnag).toHaveBeenCalledWith(
				"Error syncing subscriptions",
				expect.any(Error),
			);
		});
	});

	describe("getTitlePriceInfo", () => {
		it("should return title price information", async () => {
			const title = await createTestTitle({
				name: "Test Course",
				slug: "test-course",
				price: 2999,
				currency: "usd",
			});

			// Manually add stripeProductId since it's not in the helper
			await testDb
				.updateTable("titles")
				.set({ stripeProductId: "prod_test123" })
				.where("id", "=", title.id)
				.execute();

			const result = await getTitlePriceInfo(title.id);

			expect(result).toEqual({
				id: title.id,
				name: "Test Course",
				slug: "test-course",
				price: 2999,
				currency: "usd",
				stripeProductId: "prod_test123",
			});
		});

		it("should handle title with null stripe product ID", async () => {
			const title = await createTestTitle({
				name: "Free Course",
				slug: "free-course",
				price: 0,
				currency: "usd",
			});

			const result = await getTitlePriceInfo(title.id);

			expect(result).toEqual({
				id: title.id,
				name: "Free Course",
				slug: "free-course",
				price: 0,
				currency: "usd",
				stripeProductId: null,
			});
		});

		describe("getFullAccessSubscriptionProduct", () => {
			it("should return product and price info from default price", async () => {
				mockStripe.products.search.mockResolvedValue({
					data: [
						{
							id: "prod_full_access",
							name: "Full Access",
							active: true,
							default_price: {
								id: "price_default",
								object: "price",
								active: true,
								currency: "usd",
								unit_amount: 2999,
								type: "recurring",
							},
						},
					],
				});

				clearFullAccessProductCache();
				const result = await getFullAccessSubscriptionProduct();

				expect(result).toEqual({
					productId: "prod_full_access",
					priceId: "price_default",
				});

				expect(mockStripe.products.search).toHaveBeenCalledWith({
					query: 'name:"Full Access"',
					expand: ["data.default_price"],
				});
			});

			it("should return null and notify Bugsnag when Stripe client is not available", async () => {
				delete process.env.STRIPE_SECRET_KEY;
				const {
					getFullAccessSubscriptionProduct:
						freshGetFullAccessSubscriptionProduct,
				} = await import("../../../src/lib/stripe");
				const result = await freshGetFullAccessSubscriptionProduct();
				expect(result).toBeNull();
				expect(notifyBugsnag).toHaveBeenCalledWith(
					"Failed to initialize Stripe client for subscription product",
				);
			});

			it("should return null and notify Bugsnag when Full Access product is not found", async () => {
				mockStripe.products.search.mockResolvedValue({
					data: [],
				});

				clearFullAccessProductCache();
				const result = await getFullAccessSubscriptionProduct();

				expect(result).toBeNull();
				expect(notifyBugsnag).toHaveBeenCalledWith(
					"Full Access subscription product not found in Stripe",
				);
			});

			it("should return null and notify Bugsnag when default price is missing", async () => {
				mockStripe.products.search.mockResolvedValue({
					data: [
						{
							id: "prod_full_access",
							name: "Full Access",
							active: true,
							default_price: null,
						},
					],
				});

				clearFullAccessProductCache();
				const result = await getFullAccessSubscriptionProduct();

				expect(result).toBeNull();
				expect(notifyBugsnag).toHaveBeenCalledWith(
					"Full Access subscription product does not have a valid default price",
				);
			});

			it("should return null and notify Bugsnag when default price is a string", async () => {
				mockStripe.products.search.mockResolvedValue({
					data: [
						{
							id: "prod_full_access",
							name: "Full Access",
							active: true,
							default_price: "price_string_id",
						},
					],
				});

				clearFullAccessProductCache();
				const result = await getFullAccessSubscriptionProduct();

				expect(result).toBeNull();
				expect(notifyBugsnag).toHaveBeenCalledWith(
					"Full Access subscription product does not have a valid default price",
				);
			});

			it("should handle errors and notify Bugsnag", async () => {
				mockStripe.products.search.mockRejectedValue(
					new Error("Stripe API error"),
				);

				clearFullAccessProductCache();
				const result = await getFullAccessSubscriptionProduct();

				expect(result).toBeNull();
				expect(notifyBugsnag).toHaveBeenCalledWith(
					"Error fetching Full Access subscription product",
					expect.any(Error),
				);
			});

			it("should use cached result when cache is valid", async () => {
				mockStripe.products.search.mockResolvedValue({
					data: [
						{
							id: "prod_full_access",
							name: "Full Access",
							active: true,
							default_price: {
								id: "price_cached",
								object: "price",
								active: true,
								currency: "usd",
								unit_amount: 2999,
								type: "recurring",
							},
						},
					],
				});

				clearFullAccessProductCache();
				const result1 = await getFullAccessSubscriptionProduct();
				expect(result1).toEqual({
					productId: "prod_full_access",
					priceId: "price_cached",
				});

				const result2 = await getFullAccessSubscriptionProduct();
				expect(result2).toEqual({
					productId: "prod_full_access",
					priceId: "price_cached",
				});

				expect(mockStripe.products.search).toHaveBeenCalledTimes(1);
			});
		});

		describe("getSubscriptionCheckoutUrl", () => {
			it("should return null when Stripe client is not available", async () => {
				delete process.env.STRIPE_SECRET_KEY;
				const result = await getSubscriptionCheckoutUrl("user-123");
				expect(result).toBeNull();
			});

			it("should create subscription checkout session successfully", async () => {
				const user = await createTestUser({
					stripeCustomerId: "cus_test123",
				});

				mockStripe.products.search.mockResolvedValue({
					data: [
						{
							id: "prod_full_access",
							name: "Full Access",
							active: true,
							default_price: {
								id: "price_default",
								object: "price",
								active: true,
								currency: "usd",
								unit_amount: 2999,
								type: "recurring",
							},
						},
					],
				});

				mockStripe.checkout.sessions.create.mockResolvedValue({
					id: "cs_test123",
					url: "https://checkout.stripe.com/pay/cs_test123",
				});

				process.env.WEBSITE_URL = "https://example.com";

				clearFullAccessProductCache();
				const result = await getSubscriptionCheckoutUrl(user.id);

				expect(result).toBe("https://checkout.stripe.com/pay/cs_test123");
				expect(mockStripe.checkout.sessions.create).toHaveBeenCalledWith(
					expect.objectContaining({
						customer: "cus_test123",
						mode: "subscription",
						ui_mode: "hosted",
						payment_method_types: ["card"],
						line_items: [{ quantity: 1, price: "price_default" }],
						success_url:
							"https://example.com/thank-you?redirect=/certifications",
						cancel_url: "https://example.com/certifications?purchase=cancel",
					}),
				);
			});

			it("should create subscription checkout session with return title slug", async () => {
				const user = await createTestUser({
					email: `test-${Date.now()}@example.com`,
					stripeCustomerId: "cus_test123",
				});

				mockStripe.products.search.mockResolvedValue({
					data: [
						{
							id: "prod_full_access",
							name: "Full Access",
							active: true,
							default_price: {
								id: "price_default",
								object: "price",
								active: true,
								currency: "usd",
								unit_amount: 2999,
								type: "recurring",
							},
						},
					],
				});

				mockStripe.checkout.sessions.create.mockResolvedValue({
					id: "cs_test123",
					url: "https://checkout.stripe.com/pay/cs_test123",
				});

				process.env.WEBSITE_URL = "https://example.com";

				clearFullAccessProductCache();
				const result = await getSubscriptionCheckoutUrl(user.id, "test-course");

				expect(result).toBe("https://checkout.stripe.com/pay/cs_test123");
				expect(mockStripe.checkout.sessions.create).toHaveBeenCalledWith(
					expect.objectContaining({
						customer: "cus_test123",
						mode: "subscription",
						ui_mode: "hosted",
						payment_method_types: ["card"],
						line_items: [{ quantity: 1, price: "price_default" }],
						success_url:
							"https://example.com/thank-you?redirect=/certification/test-course",
						cancel_url:
							"https://example.com/certification/test-course?purchase=cancel",
					}),
				);
			});

			it("should handle customer creation when no existing customer", async () => {
				const user = await createTestUser({
					email: `test-customer-creation-${Math.random().toString(36)}-${Date.now()}@example.com`,
					stripeCustomerId: "",
				});

				mockStripe.customers.search.mockResolvedValue({ data: [] });
				mockStripe.customers.create.mockResolvedValue({
					id: "cus_new123",
				});

				mockStripe.products.search.mockResolvedValue({
					data: [
						{
							id: "prod_full_access",
							name: "Full Access",
							active: true,
							default_price: {
								id: "price_default",
								object: "price",
								active: true,
								currency: "usd",
								unit_amount: 2999,
								type: "recurring",
							},
						},
					],
				});

				mockStripe.checkout.sessions.create.mockResolvedValue({
					id: "cs_test123",
					url: "https://checkout.stripe.com/pay/cs_test123",
				});

				process.env.WEBSITE_URL = "https://example.com";

				const result = await getSubscriptionCheckoutUrl(user.id);

				expect(result).toBe("https://checkout.stripe.com/pay/cs_test123");
				expect(mockStripe.customers.search).toHaveBeenCalledWith({
					query: `email:"${user.email}"`,
				});
				expect(mockStripe.customers.create).toHaveBeenCalledWith({
					email: user.email,
				});
			});

			it("should return null and notify Bugsnag when subscription product is not available", async () => {
				const user = await createTestUser({
					email: `test-${Date.now()}@example.com`,
					stripeCustomerId: "cus_test123",
				});

				mockStripe.products.search.mockResolvedValue({ data: [] });

				clearFullAccessProductCache();
				const result = await getSubscriptionCheckoutUrl(user.id);

				expect(result).toBeNull();
				expect(notifyBugsnag).toHaveBeenCalledWith(
					"Failed to get Full Access subscription product",
				);
			});

			it("should handle checkout session creation errors", async () => {
				const user = await createTestUser({
					email: `test-${Date.now()}@example.com`,
					stripeCustomerId: "cus_test123",
				});

				mockStripe.products.search.mockResolvedValue({
					data: [
						{
							id: "prod_full_access",
							name: "Full Access",
							active: true,
							default_price: {
								id: "price_default",
								object: "price",
								active: true,
								currency: "usd",
								unit_amount: 2999,
								type: "recurring",
							},
						},
					],
				});

				mockStripe.checkout.sessions.create.mockRejectedValue(
					new Error("Stripe checkout error"),
				);

				clearFullAccessProductCache();
				const result = await getSubscriptionCheckoutUrl(user.id);

				expect(result).toBeNull();
				expect(notifyBugsnag).toHaveBeenCalledWith(
					"Error creating subscription checkout session",
					expect.any(Error),
				);
			});
		});

		describe("getTitleCheckoutUrl", () => {
			it("should use title slug in success and cancel URLs", async () => {
				const user = await createTestUser({
					email: `test-${Date.now()}@example.com`,
					stripeCustomerId: "cus_test123",
				});

				const title = await createTestTitle({
					name: "Test Course",
					slug: "test-course",
					price: 2999,
					currency: "usd",
				});

				mockStripe.checkout.sessions.create.mockResolvedValue({
					id: "cs_test123",
					url: "https://checkout.stripe.com/pay/cs_test123",
				});

				process.env.WEBSITE_URL = "https://example.com";

				const result = await getTitleCheckoutUrl(user.id, title.id);

				expect(result).toBe("https://checkout.stripe.com/pay/cs_test123");
				expect(mockStripe.checkout.sessions.create).toHaveBeenCalledWith(
					expect.objectContaining({
						success_url:
							"https://example.com/thank-you?redirect=/certification/test-course",
						cancel_url:
							"https://example.com/certification/test-course?purchase=cancel",
					}),
				);
			});

			it("should handle customer search errors gracefully", async () => {
				const user = await createTestUser({
					email: `test-search-error-${Math.random().toString(36)}-${Date.now()}@example.com`,
					stripeCustomerId: "",
				});

				const title = await createTestTitle({
					name: "Test Course",
					slug: "test-course",
					price: 2999,
					currency: "usd",
				});

				// Mock the checkout session creation to succeed despite the search error
				mockStripe.checkout.sessions.create.mockResolvedValue({
					id: "cs_test123",
					url: "https://checkout.stripe.com/pay/cs_test123",
				});

				mockStripe.customers.search.mockRejectedValue(
					new Error("Customer search failed"),
				);

				const result = await getTitleCheckoutUrl(user.id, title.id);

				expect(result).toBeNull();
				expect(notifyBugsnag).toHaveBeenCalledWith(
					"Failed to search for Stripe customer",
					expect.any(Error),
				);
			});

			it("should handle customer creation errors gracefully", async () => {
				const user = await createTestUser({
					email: `test-create-error-${Math.random().toString(36)}-${Date.now()}@example.com`,
					stripeCustomerId: "",
				});

				const title = await createTestTitle({
					name: "Test Course",
					slug: "test-course",
					price: 2999,
					currency: "usd",
				});

				// Mock the checkout session creation to succeed despite the create error
				mockStripe.checkout.sessions.create.mockResolvedValue({
					id: "cs_test123",
					url: "https://checkout.stripe.com/pay/cs_test123",
				});

				mockStripe.customers.search.mockResolvedValue({ data: [] });
				mockStripe.customers.create.mockRejectedValue(
					new Error("Customer creation failed"),
				);

				const result = await getTitleCheckoutUrl(user.id, title.id);

				expect(result).toBeNull();
				expect(notifyBugsnag).toHaveBeenCalledWith(
					"Failed to create Stripe customer",
					expect.any(Error),
				);
			});
		});

		describe("handleTitlePurchaseWebhookEvent", () => {
			it("should handle customer.subscription.created event", async () => {
				const stripeCustomerId = `cus_test${Date.now()}`;
				const user = await createTestUser({
					stripeCustomerId,
				});

				const event = {
					type: "customer.subscription.created",
					data: {
						object: {
							id: "sub_test123",
							customer: stripeCustomerId,
							status: "active",
							items: {
								data: [
									{
										price: {
											nickname: "monthly",
											id: "price_123",
										},
										current_period_start: Math.floor(Date.now() / 1000),
										current_period_end: Math.floor(
											(Date.now() + 30 * 24 * 60 * 60 * 1000) / 1000,
										),
									},
								],
							},
							default_payment_method: "pm_test123",
						},
					},
				};

				await handleTitlePurchaseWebhookEvent(event as any);

				expect(saveSubscription).toHaveBeenCalledWith({
					userId: user.id,
					stripeSubscriptionId: "sub_test123",
					planType: "monthly",
					status: "active",
					currentPeriodStart: expect.any(Date),
					currentPeriodEnd: expect.any(Date),
					cancellationDate: null,
					paymentMethodId: "pm_test123",
				});
			});

			it("should handle customer.subscription.created with invalid customer ID", async () => {
				const event = {
					type: "customer.subscription.created",
					data: {
						object: {
							id: "sub_test123",
							customer: null,
							status: "active",
							items: {
								data: [
									{
										price: {
											nickname: "monthly",
											id: "price_123",
										},
										current_period_start: Math.floor(Date.now() / 1000),
										current_period_end: Math.floor(
											(Date.now() + 30 * 24 * 60 * 60 * 1000) / 1000,
										),
									},
								],
							},
							default_payment_method: "pm_test123",
						},
					},
				};

				await handleTitlePurchaseWebhookEvent(event as any);

				expect(notifyBugsnag).toHaveBeenCalledWith(
					"Invalid customer ID in subscription event",
				);
			});

			it("should handle customer.subscription.created with non-existent user", async () => {
				const event = {
					type: "customer.subscription.created",
					data: {
						object: {
							id: "sub_test123",
							customer: "cus_nonexistent",
							status: "active",
							items: {
								data: [
									{
										price: {
											nickname: "monthly",
											id: "price_123",
										},
										current_period_start: Math.floor(Date.now() / 1000),
										current_period_end: Math.floor(
											(Date.now() + 30 * 24 * 60 * 60 * 1000) / 1000,
										),
									},
								],
							},
							default_payment_method: "pm_test123",
						},
					},
				};

				await handleTitlePurchaseWebhookEvent(event as any);

				expect(notifyBugsnag).toHaveBeenCalledWith(
					"No user found for Stripe customer ID: cus_nonexistent",
				);
			});
		});
	});
});
