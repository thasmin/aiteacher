import { TRPCError } from "@trpc/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { billingRouter } from "../../../src/trpc/billing";
import {
	createTestSession,
	createTestTitle,
	createTestUser,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { mockSession } from "./utils";

// Mock dependencies
const mockStripe = { billingPortal: { sessions: { create: vi.fn() } } } as any;

vi.mock("../../../src/lib/stripe", () => ({
	getStripeClient: vi.fn(() => mockStripe),
	isUserSubscribed: vi.fn(),
	getSubscriptionCheckoutUrl: vi.fn(),
	getTitleCheckoutUrl: vi.fn(),
}));

vi.mock("../../../src/lib/exchangeRates", () => ({
	getCurrencyFromLocale: vi.fn((locale: string) => {
		const map: Record<string, string> = {
			"en-US": "USD",
			"en-GB": "GBP",
			"ja-JP": "JPY",
			"de-DE": "EUR",
		};
		return map[locale] ?? "USD";
	}),
	convertPrice: vi.fn(),
	getUsdExchangeRate: vi.fn(),
}));

vi.mock("../../postgres/utils", () => ({
	notifyBugsnag: vi.fn(),
}));

describe("Billing tRPC Router", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("isSubscribed query", () => {
		it("should require authenticated user", async () => {
			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(null);

			const caller = billingRouter.createCaller({});

			await expect(caller.isSubscribed()).rejects.toThrow(/UNAUTHORIZED/);
		});

		it("should call isUserSubscribed with user ID", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { isUserSubscribed } = await import("../../../src/lib/stripe");
			const mockIsSubscribed = vi.mocked(isUserSubscribed);
			mockIsSubscribed.mockResolvedValue({ isSubscribed: false });

			const caller = billingRouter.createCaller({});
			await caller.isSubscribed();

			expect(mockIsSubscribed).toHaveBeenCalledWith(user.id);
		});

		it("should return subscription status when user is not subscribed", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { isUserSubscribed } = await import("../../../src/lib/stripe");
			const mockIsSubscribed = vi.mocked(isUserSubscribed);
			mockIsSubscribed.mockResolvedValue({ isSubscribed: false });

			const caller = billingRouter.createCaller({});
			const result = await caller.isSubscribed();

			expect(result).toEqual({ isSubscribed: false });
		});

		it("should return subscription status when user is subscribed", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { isUserSubscribed } = await import("../../../src/lib/stripe");
			const mockIsSubscribed = vi.mocked(isUserSubscribed);
			const futureDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
			mockIsSubscribed.mockResolvedValue({
				isSubscribed: true,
				subscription: {
					status: "active",
					planType: "monthly",
					currentPeriodEnd: futureDate,
				},
			});

			const caller = billingRouter.createCaller({});
			const result = await caller.isSubscribed();

			expect(result.isSubscribed).toBe(true);
			expect(result.subscription?.status).toBe("active");
			expect(result.subscription?.planType).toBe("monthly");
		});

		it("should return unsubscribed on error instead of throwing", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { isUserSubscribed } = await import("../../../src/lib/stripe");
			const mockIsSubscribed = vi.mocked(isUserSubscribed);
			mockIsSubscribed.mockRejectedValue(
				new Error("Database connection failed"),
			);

			const caller = billingRouter.createCaller({});
			const result = await caller.isSubscribed();

			// Should return unsubscribed rather than throwing
			expect(result).toEqual({ isSubscribed: false });
		});
	});

	describe("subscriptionUrl mutation", () => {
		it("should require authenticated user", async () => {
			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(null);

			const caller = billingRouter.createCaller({});

			await expect(
				caller.subscriptionUrl({ returnToTitleSlug: undefined }),
			).rejects.toThrow(/UNAUTHORIZED/);
		});

		it("should validate user exists", async () => {
			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			const fakeSession = await createTestSession(await createTestUser());
			const fakeUser = { id: "nonexistent-user" };
			mockGetSession.mockResolvedValue(mockSession(fakeSession, fakeUser));

			const caller = billingRouter.createCaller({});

			await expect(
				caller.subscriptionUrl({ returnToTitleSlug: undefined }),
			).rejects.toThrow(/User account not found/);
		});

		it("should call getSubscriptionCheckoutUrl with user ID", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { getSubscriptionCheckoutUrl } = await import(
				"../../../src/lib/stripe"
			);
			const mockGetUrl = vi.mocked(getSubscriptionCheckoutUrl);
			mockGetUrl.mockResolvedValue(
				"https://checkout.stripe.com/pay/cs_test123",
			);

			const caller = billingRouter.createCaller({});
			await caller.subscriptionUrl({ returnToTitleSlug: undefined });

			expect(mockGetUrl).toHaveBeenCalledWith(user.id, undefined);
		});

		it("should pass returnToTitleSlug parameter to getSubscriptionCheckoutUrl", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { getSubscriptionCheckoutUrl } = await import(
				"../../../src/lib/stripe"
			);
			const mockGetUrl = vi.mocked(getSubscriptionCheckoutUrl);
			mockGetUrl.mockResolvedValue(
				"https://checkout.stripe.com/pay/cs_test123",
			);

			const caller = billingRouter.createCaller({});
			await caller.subscriptionUrl({ returnToTitleSlug: "test-course" });

			expect(mockGetUrl).toHaveBeenCalledWith(user.id, "test-course");
		});

		it("should return subscription checkout URL", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { getSubscriptionCheckoutUrl } = await import(
				"../../../src/lib/stripe"
			);
			const mockGetUrl = vi.mocked(getSubscriptionCheckoutUrl);
			const expectedUrl = "https://checkout.stripe.com/pay/cs_test123";
			mockGetUrl.mockResolvedValue(expectedUrl);

			const caller = billingRouter.createCaller({});
			const result = await caller.subscriptionUrl({
				returnToTitleSlug: undefined,
			});

			expect(result).toBe(expectedUrl);
		});

		it("should throw INTERNAL_SERVER_ERROR when URL creation fails", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { getSubscriptionCheckoutUrl } = await import(
				"../../../src/lib/stripe"
			);
			const mockGetUrl = vi.mocked(getSubscriptionCheckoutUrl);
			mockGetUrl.mockResolvedValue(null);

			const caller = billingRouter.createCaller({});

			await expect(
				caller.subscriptionUrl({ returnToTitleSlug: undefined }),
			).rejects.toThrow(/Unable to create checkout session/);
		});

		it("should sanitize error messages", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { getSubscriptionCheckoutUrl } = await import(
				"../../../src/lib/stripe"
			);
			const mockGetUrl = vi.mocked(getSubscriptionCheckoutUrl);
			mockGetUrl.mockRejectedValue(
				new Error("Stripe API key is invalid: sk_live_xyz"),
			);

			const caller = billingRouter.createCaller({});

			try {
				await caller.subscriptionUrl({ returnToTitleSlug: undefined });
				expect.fail("Should have thrown");
			} catch (error) {
				expect(error).toBeInstanceOf(TRPCError);
				// Should not leak Stripe secret details
				const message = (error as TRPCError).message;
				expect(message).not.toContain("sk_live");
				expect(message).not.toContain("Stripe");
			}
		});
	});

	describe("billingPortalUrl query", () => {
		it("should require authenticated user", async () => {
			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(null);

			const caller = billingRouter.createCaller({});

			await expect(caller.billingPortalUrl()).rejects.toThrow(/UNAUTHORIZED/);
		});

		it("should throw error when user not found in database", async () => {
			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			const fakeSession = await createTestSession(await createTestUser());
			const fakeUser = { id: "nonexistent-user" };
			mockGetSession.mockResolvedValue(mockSession(fakeSession, fakeUser));

			const caller = billingRouter.createCaller({});

			await expect(caller.billingPortalUrl()).rejects.toThrow(
				/User account not found/,
			);
		});

		it("should create Stripe customer if user doesn't have one", async () => {
			const user = await createTestUser({ stripeCustomerId: "" });
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { getStripeClient } = await import("../../../src/lib/stripe");
			const mockGetClient = vi.mocked(getStripeClient);
			const stripeClientWithCustomers = {
				...mockStripe,
				customers: {
					search: vi.fn().mockResolvedValue({ data: [] }),
					create: vi.fn().mockResolvedValue({ id: "cus_new_customer" }),
				},
			} as any;
			mockGetClient.mockReturnValue(stripeClientWithCustomers);

			stripeClientWithCustomers.billingPortal.sessions.create.mockResolvedValue({
				url: "https://billing.stripe.com/session/test123",
			});

			process.env.WEBSITE_URL = "https://example.com";

			const caller = billingRouter.createCaller({});
			const result = await caller.billingPortalUrl();

			// Verify customer was created
			expect(stripeClientWithCustomers.customers.create).toHaveBeenCalledWith({
				email: user.email,
				name: user.name,
			});

			// Verify billing portal was created with new customer
			expect(
				stripeClientWithCustomers.billingPortal.sessions.create,
			).toHaveBeenCalledWith({
				customer: "cus_new_customer",
				return_url: "https://example.com",
			});

			// Verify URL is returned
			expect(result).toBe("https://billing.stripe.com/session/test123");
		});

		it("should throw error when Stripe client is not available", async () => {
			const user = await createTestUser({
				stripeCustomerId: "cus_test123",
			});
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { getStripeClient } = await import("../../../src/lib/stripe");
			const mockGetClient = vi.mocked(getStripeClient);
			mockGetClient.mockReturnValue(null);

			const caller = billingRouter.createCaller({});

			await expect(caller.billingPortalUrl()).rejects.toThrow(
				/temporarily unavailable/,
			);
		});

		it("should return billing portal URL", async () => {
			const user = await createTestUser({
				stripeCustomerId: "cus_test123",
			});
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { getStripeClient } = await import("../../../src/lib/stripe");
			const mockGetClient = vi.mocked(getStripeClient);
			mockGetClient.mockReturnValue(mockStripe);

			mockStripe.billingPortal.sessions.create.mockResolvedValue({
				url: "https://billing.stripe.com/session/test123",
			});

			process.env.WEBSITE_URL = "https://example.com";

			const caller = billingRouter.createCaller({});
			const result = await caller.billingPortalUrl();

			expect(result).toBe("https://billing.stripe.com/session/test123");
		});

		it("should create billing portal with correct parameters", async () => {
			const user = await createTestUser({
				stripeCustomerId: "cus_test123",
			});
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { getStripeClient } = await import("../../../src/lib/stripe");
			const mockGetClient = vi.mocked(getStripeClient);
			mockGetClient.mockReturnValue(mockStripe);

			mockStripe.billingPortal.sessions.create.mockResolvedValue({
				url: "https://billing.stripe.com/session/test123",
			});

			process.env.WEBSITE_URL = "https://example.com";

			const caller = billingRouter.createCaller({});
			await caller.billingPortalUrl();

			expect(mockStripe.billingPortal.sessions.create).toHaveBeenCalledWith({
				customer: "cus_test123",
				return_url: "https://example.com",
			});
		});

		it("should handle network timeout errors with specific message", async () => {
			const user = await createTestUser({
				stripeCustomerId: "cus_test123",
			});
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { getStripeClient } = await import("../../../src/lib/stripe");
			const mockGetClient = vi.mocked(getStripeClient);
			mockGetClient.mockReturnValue(mockStripe);

			mockStripe.billingPortal.sessions.create.mockRejectedValue(
				new Error("Request timeout: took too long"),
			);

			const caller = billingRouter.createCaller({});

			try {
				await caller.billingPortalUrl();
				expect.fail("Should have thrown");
			} catch (error) {
				expect(error).toBeInstanceOf(TRPCError);
				const message = (error as TRPCError).message;
				expect(message).toContain("reach billing service");
			}
		});

		it("should throw INTERNAL_SERVER_ERROR for Stripe API errors", async () => {
			const user = await createTestUser({
				stripeCustomerId: "cus_test123",
			});
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { getStripeClient } = await import("../../../src/lib/stripe");
			const mockGetClient = vi.mocked(getStripeClient);
			mockGetClient.mockReturnValue(mockStripe);

			mockStripe.billingPortal.sessions.create.mockRejectedValue(
				new Error("Invalid customer ID"),
			);

			const caller = billingRouter.createCaller({});

			try {
				await caller.billingPortalUrl();
				expect.fail("Should have thrown an error");
			} catch (error) {
				expect(error).toBeInstanceOf(TRPCError);
				expect((error as TRPCError).code).toBe("INTERNAL_SERVER_ERROR");
			}
		});
	});

	describe("titleCheckoutUrl mutation", () => {
		it("should require authenticated user", async () => {
			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(null);

			const caller = billingRouter.createCaller({});

			await expect(caller.titleCheckoutUrl({ titleId: 1 })).rejects.toThrow(
				/UNAUTHORIZED/,
			);
		});

		it("should validate title exists", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = billingRouter.createCaller({});

			await expect(
				caller.titleCheckoutUrl({ titleId: 999999 }),
			).rejects.toThrow(/not found/);
		});

		it("should throw NOT_FOUND for invalid title ID", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = billingRouter.createCaller({});

			try {
				await caller.titleCheckoutUrl({ titleId: 999999 });
				expect.fail("Should have thrown");
			} catch (error) {
				expect(error).toBeInstanceOf(TRPCError);
				expect((error as TRPCError).code).toBe("NOT_FOUND");
			}
		});

		it("should validate user exists", async () => {
			const title = await createTestTitle();
			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			const fakeSession = await createTestSession(await createTestUser());
			const fakeUser = { id: "nonexistent-user" };
			mockGetSession.mockResolvedValue(mockSession(fakeSession, fakeUser));

			const caller = billingRouter.createCaller({});

			await expect(
				caller.titleCheckoutUrl({ titleId: title.id }),
			).rejects.toThrow(/User account not found/);
		});

		it("should call getTitleCheckoutUrl with user ID and title ID", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { getTitleCheckoutUrl } = await import("../../../src/lib/stripe");
			const mockGetUrl = vi.mocked(getTitleCheckoutUrl);
			mockGetUrl.mockResolvedValue(
				"https://checkout.stripe.com/pay/cs_test123",
			);

			const caller = billingRouter.createCaller({});
			await caller.titleCheckoutUrl({ titleId: title.id });

			expect(mockGetUrl).toHaveBeenCalledWith(user.id, title.id, undefined);
		});

		it("should return title checkout URL", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { getTitleCheckoutUrl } = await import("../../../src/lib/stripe");
			const mockGetUrl = vi.mocked(getTitleCheckoutUrl);
			const expectedUrl = "https://checkout.stripe.com/pay/cs_test456";
			mockGetUrl.mockResolvedValue(expectedUrl);

			const caller = billingRouter.createCaller({});
			const result = await caller.titleCheckoutUrl({ titleId: title.id });

			expect(result).toBe(expectedUrl);
		});

		it("should throw INTERNAL_SERVER_ERROR when URL creation fails", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { getTitleCheckoutUrl } = await import("../../../src/lib/stripe");
			const mockGetUrl = vi.mocked(getTitleCheckoutUrl);
			mockGetUrl.mockResolvedValue(null);

			const caller = billingRouter.createCaller({});

			await expect(
				caller.titleCheckoutUrl({ titleId: title.id }),
			).rejects.toThrow(/Unable to create checkout/);
		});

		it("should include title name in error message when checkout fails", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle({ name: "Advanced Python" });

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { getTitleCheckoutUrl } = await import("../../../src/lib/stripe");
			const mockGetUrl = vi.mocked(getTitleCheckoutUrl);
			mockGetUrl.mockResolvedValue(null);

			const caller = billingRouter.createCaller({});

			try {
				await caller.titleCheckoutUrl({ titleId: title.id });
				expect.fail("Should have thrown");
			} catch (error) {
				const message = (error as TRPCError).message;
				expect(message).toContain("Advanced Python");
			}
		});

		it("should handle multiple title purchases by same user", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title1 = await createTestTitle();
			const title2 = await createTestTitle();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { getTitleCheckoutUrl } = await import("../../../src/lib/stripe");
			const mockGetUrl = vi.mocked(getTitleCheckoutUrl);
			mockGetUrl.mockResolvedValue("https://checkout.stripe.com/pay/cs_test");

			const caller = billingRouter.createCaller({});

			const result1 = await caller.titleCheckoutUrl({
				titleId: title1.id,
			});
			const result2 = await caller.titleCheckoutUrl({
				titleId: title2.id,
			});

			expect(result1).toBeDefined();
			expect(result2).toBeDefined();
			expect(mockGetUrl).toHaveBeenCalledTimes(2);
			expect(mockGetUrl).toHaveBeenCalledWith(user.id, title1.id, undefined);
			expect(mockGetUrl).toHaveBeenCalledWith(user.id, title2.id, undefined);
		});
	});

	describe("getLocalizedPrice query", () => {
		it("should throw NOT_FOUND for non-existent title", async () => {
			const caller = billingRouter.createCaller({});

			await expect(
				caller.getLocalizedPrice({ titleId: 999999 }),
			).rejects.toThrow(/not found/i);
		});

		it("should return original price when no conversion needed (same currency)", async () => {
			const title = await createTestTitle({ price: 2999, currency: "USD" });

			const { getUsdExchangeRate } = await import(
				"../../../src/lib/exchangeRates"
			);
			vi.mocked(getUsdExchangeRate).mockResolvedValue(1);

			const caller = billingRouter.createCaller({});
			const result = await caller.getLocalizedPrice({
				titleId: title.id,
				currency: "USD",
			});

			expect(result.price).toBe(2999);
			expect(result.currency).toBe("USD");
			expect(result.isConverted).toBe(false);
			expect(result.exchangeRate).toBe(1);
		});

		it("should convert price to target currency", async () => {
			const title = await createTestTitle({ price: 2999, currency: "USD" });

			const { convertPrice, getUsdExchangeRate } = await import(
				"../../../src/lib/exchangeRates"
			);
			vi.mocked(convertPrice).mockResolvedValue({
				amount: 2759,
				currency: "EUR",
				originalAmount: 2999,
				originalCurrency: "USD",
				exchangeRate: 0.92,
			});
			vi.mocked(getUsdExchangeRate).mockResolvedValue(0.92);

			const caller = billingRouter.createCaller({});
			const result = await caller.getLocalizedPrice({
				titleId: title.id,
				currency: "EUR",
			});

			expect(result.price).toBe(2759);
			expect(result.currency).toBe("EUR");
			expect(result.isConverted).toBe(true);
			expect(result.exchangeRate).toBe(0.92);
			expect(result.usdExchangeRate).toBe(0.92);
		});

		it("should use locale to determine target currency when currency not specified", async () => {
			const title = await createTestTitle({ price: 2999, currency: "USD" });

			const { convertPrice, getUsdExchangeRate } = await import(
				"../../../src/lib/exchangeRates"
			);
			vi.mocked(convertPrice).mockResolvedValue({
				amount: 447851,
				currency: "JPY",
				originalAmount: 2999,
				originalCurrency: "USD",
				exchangeRate: 149.5,
			});
			vi.mocked(getUsdExchangeRate).mockResolvedValue(149.5);

			const caller = billingRouter.createCaller({});
			const result = await caller.getLocalizedPrice({
				titleId: title.id,
				locale: "ja-JP",
			});

			expect(result.currency).toBe("JPY");
			expect(result.isConverted).toBe(true);
		});

		it("should fall back to original price when conversion fails", async () => {
			const title = await createTestTitle({ price: 2999, currency: "USD" });

			const { convertPrice, getUsdExchangeRate } = await import(
				"../../../src/lib/exchangeRates"
			);
			vi.mocked(convertPrice).mockResolvedValue(null);
			vi.mocked(getUsdExchangeRate).mockResolvedValue(null);

			const caller = billingRouter.createCaller({});
			const result = await caller.getLocalizedPrice({
				titleId: title.id,
				currency: "XYZ", // Unknown currency
			});

			expect(result.price).toBe(2999);
			expect(result.currency).toBe("USD");
			expect(result.isConverted).toBe(false);
		});

		it("should handle case-insensitive currency comparison", async () => {
			const title = await createTestTitle({ price: 2999, currency: "usd" });

			const { getUsdExchangeRate } = await import(
				"../../../src/lib/exchangeRates"
			);
			vi.mocked(getUsdExchangeRate).mockResolvedValue(1);

			const caller = billingRouter.createCaller({});
			const result = await caller.getLocalizedPrice({
				titleId: title.id,
				currency: "USD",
			});

			expect(result.isConverted).toBe(false);
			expect(result.currency).toBe("USD");
		});

		it("should return usdExchangeRate for comparison prices", async () => {
			const title = await createTestTitle({ price: 2999, currency: "EUR" });

			const { convertPrice, getUsdExchangeRate } = await import(
				"../../../src/lib/exchangeRates"
			);
			vi.mocked(convertPrice).mockResolvedValue({
				amount: 2369,
				currency: "GBP",
				originalAmount: 2999,
				originalCurrency: "EUR",
				exchangeRate: 0.79,
			});
			// USD to GBP rate (different from EUR to GBP)
			vi.mocked(getUsdExchangeRate).mockResolvedValue(0.79);

			const caller = billingRouter.createCaller({});
			const result = await caller.getLocalizedPrice({
				titleId: title.id,
				currency: "GBP",
			});

			expect(result.usdExchangeRate).toBe(0.79);
		});
	});

	describe("Integration scenarios", () => {
		it("should handle subscription workflow", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { isUserSubscribed, getSubscriptionCheckoutUrl } = await import(
				"../../../src/lib/stripe"
			);
			const mockIsSubscribed = vi.mocked(isUserSubscribed);
			const mockGetUrl = vi.mocked(getSubscriptionCheckoutUrl);

			mockIsSubscribed.mockResolvedValue({ isSubscribed: false });
			mockGetUrl.mockResolvedValue(
				"https://checkout.stripe.com/pay/cs_test123",
			);

			const caller = billingRouter.createCaller({});

			const status = await caller.isSubscribed();
			expect(status.isSubscribed).toBe(false);

			const url = await caller.subscriptionUrl({
				returnToTitleSlug: undefined,
			});
			expect(url).toBeDefined();
		});

		it("should handle title purchase workflow", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const { getTitleCheckoutUrl } = await import("../../../src/lib/stripe");
			const mockGetUrl = vi.mocked(getTitleCheckoutUrl);
			mockGetUrl.mockResolvedValue(
				"https://checkout.stripe.com/pay/cs_title123",
			);

			const caller = billingRouter.createCaller({});
			const result = await caller.titleCheckoutUrl({ titleId: title.id });

			expect(result).toBe("https://checkout.stripe.com/pay/cs_title123");
		});
	});
});
