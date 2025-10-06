import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({
	createServerFn: vi.fn((_config) => ({
		handler: (fn: unknown) => fn,
		inputValidator: vi.fn((_schema) => ({
			handler: (fn: unknown) => fn,
		})),
	})),
}));

vi.mock("../../../src/lib/auth", () => ({
	getSession: vi.fn(),
}));

vi.mock("../../../src/lib/stripe", () => ({
	isUserSubscribed: vi.fn(),
	getTitlePriceInfo: vi.fn(),
	getTitleCheckoutUrl: vi.fn(),
	syncUserSubscriptions: vi.fn(),
}));

vi.mock("../../../src/lib/db/subscription", () => ({
	getUserSubscription: vi.fn(),
}));

vi.mock("../../../src/lib/db/titlePurchase", () => ({
	getUserTitlePurchase: vi.fn(),
	hasUserPurchasedTitle: vi.fn(),
}));

vi.mock("../../../postgres/utils", () => ({
	notifyBugsnag: vi.fn(),
}));

import { notifyBugsnag } from "../../../postgres/utils";
import { getSession } from "../../../src/lib/auth";
import { getUserSubscription } from "../../../src/lib/db/subscription";
import {
	getUserTitlePurchase,
	hasUserPurchasedTitle,
} from "../../../src/lib/db/titlePurchase";
import {
	getTitleCheckoutUrl,
	getTitlePriceInfo,
	isUserSubscribed,
	syncUserSubscriptions,
} from "../../../src/lib/stripe";

import {
	checkTitlePurchase,
	createTitleCheckoutUrl,
	getTitlePurchaseDetails,
	isSubscribed,
	loadUserSubscriptionDetails,
	syncSubscription,
} from "../../../src/lib/stripeServerFns";

describe("Stripe Server Functions", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	const mockUser = {
		id: "user-123",
		userId: "user-123",
		name: "Test User",
		email: "test@example.com",
		stripeCustomerId: "cus_test123",
		role: "student",
	};

	describe("loadUserSubscriptionDetails", () => {
		it("should return null when user is not authenticated", async () => {
			vi.mocked(getSession).mockResolvedValue(null);

			const result = await loadUserSubscriptionDetails();

			expect(result).toBeNull();
			expect(getUserSubscription).not.toHaveBeenCalled();
		});

		it("should return user subscription when authenticated", async () => {
			const mockSubscription = {
				id: 1,
				userId: "user-123",
				stripeSubscriptionId: "sub_test123",
				planType: "monthly",
				status: "active",
				currentPeriodStart: new Date(),
				currentPeriodEnd: new Date(),
				cancellationDate: null,
				paymentMethodId: "pm_test123",
				createdAt: new Date() as any,
				updatedAt: new Date() as any,
			};

			vi.mocked(getSession).mockResolvedValue(mockUser);
			vi.mocked(getUserSubscription).mockResolvedValue(mockSubscription);

			const result = await loadUserSubscriptionDetails();

			expect(result).toEqual(mockSubscription);
			expect(getUserSubscription).toHaveBeenCalledWith("user-123");
		});
	});

	describe("syncSubscription", () => {
		it("should return error when user is not authenticated", async () => {
			vi.mocked(getSession).mockResolvedValue(null);

			const result = await syncSubscription();

			expect(result).toEqual({
				success: false,
				error: "User not authenticated",
			});
		});

		it("should sync subscriptions successfully", async () => {
			vi.mocked(getSession).mockResolvedValue(mockUser);
			vi.mocked(syncUserSubscriptions).mockResolvedValue(undefined);

			const result = await syncSubscription();

			expect(result).toEqual({ success: true });
			expect(syncUserSubscriptions).toHaveBeenCalledWith(
				"user-123",
				"cus_test123",
			);
		});

		it("should handle sync errors", async () => {
			vi.mocked(getSession).mockResolvedValue(mockUser);
			vi.mocked(syncUserSubscriptions).mockRejectedValue(
				new Error("Sync failed"),
			);

			const result = await syncSubscription();

			expect(result).toEqual({
				success: false,
				error: "Sync failed",
			});
			expect(notifyBugsnag).toHaveBeenCalledWith(
				"Error syncing subscription:",
				expect.any(Error),
			);
		});
	});

	describe("checkTitlePurchase", () => {
		it("should return error when user is not authenticated", async () => {
			vi.mocked(getSession).mockResolvedValue(null);

			const result = await checkTitlePurchase({ data: { titleId: 1 } });

			expect(result).toEqual({
				purchased: false,
				error: "User not authenticated",
			});
		});

		it("should return purchased true when user has subscription", async () => {
			vi.mocked(getSession).mockResolvedValue(mockUser);
			vi.mocked(isUserSubscribed).mockResolvedValue({
				isSubscribed: true,
				subscription: {
					status: "active",
					planType: "monthly",
					currentPeriodEnd: new Date(),
				},
			});

			const result = await checkTitlePurchase({ data: { titleId: 1 } });

			expect(result).toEqual({ purchased: true, subscription: true });
		});

		it("should check individual title purchase when no subscription", async () => {
			vi.mocked(getSession).mockResolvedValue(mockUser);
			vi.mocked(isUserSubscribed).mockResolvedValue({ isSubscribed: false });
			vi.mocked(hasUserPurchasedTitle).mockResolvedValue(true);

			const result = await checkTitlePurchase({ data: { titleId: 1 } });

			expect(result).toEqual({ purchased: true, subscription: false });
			expect(hasUserPurchasedTitle).toHaveBeenCalledWith("user-123", 1);
		});

		it("should handle errors", async () => {
			vi.mocked(getSession).mockResolvedValue(mockUser);
			vi.mocked(isUserSubscribed).mockRejectedValue(new Error("Check failed"));

			const result = await checkTitlePurchase({ data: { titleId: 1 } });

			expect(result).toEqual({
				purchased: false,
				error: "Check failed",
			});
			expect(notifyBugsnag).toHaveBeenCalledWith(
				"Error checking title purchase:",
				expect.any(Error),
			);
		});
	});

	describe("getTitlePurchaseDetails", () => {
		it("should return error when user is not authenticated", async () => {
			vi.mocked(getSession).mockResolvedValue(null);

			const result = await getTitlePurchaseDetails({ data: { titleId: 1 } });

			expect(result).toEqual({ error: "User not authenticated" });
		});

		it("should return error when title is not available", async () => {
			vi.mocked(getSession).mockResolvedValue(mockUser);
			vi.mocked(getTitlePriceInfo).mockResolvedValue(null);

			const result = await getTitlePurchaseDetails({ data: { titleId: 1 } });

			expect(result).toEqual({ error: "Title not available for purchase" });
		});

		it("should return title and purchase details", async () => {
			const mockPriceInfo = {
				id: 1,
				slug: "test-course",
				name: "Test Course",
				price: 2999,
				currency: "usd",
				stripeProductId: "prod_test123",
			};

			const mockPurchase = {
				id: 1,
				userId: "user-123",
				titleId: 1,
				stripeCheckoutSessionId: "cs_test123",
				stripePaymentIntentId: "pi_test123",
				amountPaid: 2999,
				currency: "usd",
				status: "complete" as const,
				purchasedAt: new Date(),
				createdAt: new Date(),
				updatedAt: new Date(),
			};

			vi.mocked(getSession).mockResolvedValue(mockUser);
			vi.mocked(getTitlePriceInfo).mockResolvedValue(mockPriceInfo);
			vi.mocked(getUserTitlePurchase).mockResolvedValue(mockPurchase);

			const result = await getTitlePurchaseDetails({ data: { titleId: 1 } });

			expect(result).toEqual({
				title: {
					id: 1,
					name: "Test Course",
					price: 29.99, // Converted from cents
					currency: "usd",
				},
				purchase: {
					status: "complete",
					purchasedAt: mockPurchase.purchasedAt,
				},
			});
		});

		it("should return title details without purchase when not purchased", async () => {
			const mockPriceInfo = {
				id: 1,
				slug: "test-course",
				name: "Test Course",
				price: 2999,
				currency: "usd",
				stripeProductId: "prod_test123",
			};

			vi.mocked(getSession).mockResolvedValue(mockUser);
			vi.mocked(getTitlePriceInfo).mockResolvedValue(mockPriceInfo);
			vi.mocked(getUserTitlePurchase).mockResolvedValue(null);

			const result = await getTitlePurchaseDetails({ data: { titleId: 1 } });

			expect(result).toEqual({
				title: {
					id: 1,
					name: "Test Course",
					price: 29.99,
					currency: "usd",
				},
				purchase: null,
			});
		});

		it("should handle errors", async () => {
			vi.mocked(getSession).mockResolvedValue(mockUser);
			vi.mocked(getTitlePriceInfo).mockRejectedValue(
				new Error("Database error"),
			);

			const result = await getTitlePurchaseDetails({ data: { titleId: 1 } });

			expect(result).toEqual({ error: "Database error" });
			expect(notifyBugsnag).toHaveBeenCalledWith(
				"Error getting title purchase details:",
				expect.any(Error),
			);
		});
	});

	describe("createTitleCheckoutUrl", () => {
		it("should return error when user is not authenticated", async () => {
			vi.mocked(getSession).mockResolvedValue(null);

			const result = await createTitleCheckoutUrl({ data: { titleId: 1 } });

			expect(result).toEqual({
				success: false,
				error: "User not authenticated",
			});
		});

		it("should return error when user already has subscription", async () => {
			vi.mocked(getSession).mockResolvedValue(mockUser);
			vi.mocked(isUserSubscribed).mockResolvedValue({
				isSubscribed: true,
				subscription: {
					status: "active",
					planType: "monthly",
					currentPeriodEnd: new Date(),
				},
			});

			const result = await createTitleCheckoutUrl({ data: { titleId: 1 } });

			expect(result).toEqual({
				success: false,
				error:
					"You already have an active subscription that includes all titles",
			});
		});

		it("should return error when title already purchased", async () => {
			vi.mocked(getSession).mockResolvedValue(mockUser);
			vi.mocked(isUserSubscribed).mockResolvedValue({ isSubscribed: false });
			vi.mocked(hasUserPurchasedTitle).mockResolvedValue(true);

			const result = await createTitleCheckoutUrl({ data: { titleId: 1 } });

			expect(result).toEqual({
				success: false,
				error: "You have already purchased this title",
			});
		});

		it("should create checkout URL successfully", async () => {
			const checkoutUrl = "https://checkout.stripe.com/test";

			vi.mocked(getSession).mockResolvedValue(mockUser);
			vi.mocked(isUserSubscribed).mockResolvedValue({ isSubscribed: false });
			vi.mocked(hasUserPurchasedTitle).mockResolvedValue(false);
			vi.mocked(getTitleCheckoutUrl).mockResolvedValue(checkoutUrl);

			const result = await createTitleCheckoutUrl({ data: { titleId: 1 } });

			expect(result).toEqual({ success: true, url: checkoutUrl });
			expect(getTitleCheckoutUrl).toHaveBeenCalledWith("user-123", 1);
		});

		it("should return error when checkout URL creation fails", async () => {
			vi.mocked(getSession).mockResolvedValue(mockUser);
			vi.mocked(isUserSubscribed).mockResolvedValue({ isSubscribed: false });
			vi.mocked(hasUserPurchasedTitle).mockResolvedValue(false);
			vi.mocked(getTitleCheckoutUrl).mockResolvedValue(null);

			const result = await createTitleCheckoutUrl({ data: { titleId: 1 } });

			expect(result).toEqual({
				success: false,
				error: "Failed to create checkout URL",
			});
		});

		it("should handle errors", async () => {
			vi.mocked(getSession).mockResolvedValue(mockUser);
			vi.mocked(isUserSubscribed).mockRejectedValue(
				new Error("Subscription check failed"),
			);

			const result = await createTitleCheckoutUrl({ data: { titleId: 1 } });

			expect(result).toEqual({
				success: false,
				error: "Subscription check failed",
			});
			expect(notifyBugsnag).toHaveBeenCalledWith(
				"Error creating title checkout URL:",
				expect.any(Error),
			);
		});
	});

	describe("isSubscribed", () => {
		it("should return false when no session", async () => {
			vi.mocked(getSession).mockResolvedValue(null);

			const result = await isSubscribed();

			expect(result).toBe(false);
		});

		it("should return subscription status", async () => {
			vi.mocked(getSession).mockResolvedValue(mockUser);
			vi.mocked(isUserSubscribed).mockResolvedValue({
				isSubscribed: true,
				subscription: {
					status: "active",
					planType: "monthly",
					currentPeriodEnd: new Date(),
				},
			});

			const result = await isSubscribed();

			expect(result).toBe(true);
			expect(isUserSubscribed).toHaveBeenCalledWith("user-123");
		});

		it("should return false when not subscribed", async () => {
			vi.mocked(getSession).mockResolvedValue(mockUser);
			vi.mocked(isUserSubscribed).mockResolvedValue({ isSubscribed: false });

			const result = await isSubscribed();

			expect(result).toBe(false);
		});
	});
});
