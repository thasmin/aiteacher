import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	getStripeClient,
	getTitlePriceInfo,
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
};
vi.mock("stripe", () => {
	return { default: vi.fn(() => mockStripe) };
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

			await expect(
				syncUserSubscriptions(userId, stripeCustomerId),
			).rejects.toThrow("Stripe API error");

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
	});
});
