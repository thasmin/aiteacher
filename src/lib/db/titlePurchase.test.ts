import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createTestTitle,
	createTestTitlePurchase,
	createTestUser,
} from "../../../tests/db/helpers";
import { setupTestDatabase } from "../../../tests/db/setup-test-db";
import {
	getUserTitlePurchase,
	hasUserPurchasedTitle,
	saveTitlePurchase,
	type TitlePurchaseData,
} from "./titlePurchase";

describe("Database - Title Purchase", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("saveTitlePurchase", () => {
		it("should create a new purchase when one does not exist", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			const purchaseData: TitlePurchaseData = {
				userId: user.id,
				titleId: title.id,
				stripeCheckoutSessionId: "cs_test_new",
				stripePaymentIntentId: "pi_test_new",
				amountPaid: 1299,
				currency: "USD",
				status: "complete",
			};

			const purchaseId = await saveTitlePurchase(purchaseData);

			expect(purchaseId).toBeDefined();
			expect(typeof purchaseId).toBe("number");

			// Verify it was saved
			const savedPurchase = await getUserTitlePurchase(user.id, title.id);
			expect(savedPurchase).toBeDefined();
			expect(savedPurchase?.amountPaid).toBe(1299);
			expect(savedPurchase?.status).toBe("complete");
		});

		it("should update an existing purchase when one exists", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			// Create initial purchase
			const initialPurchaseData: TitlePurchaseData = {
				userId: user.id,
				titleId: title.id,
				stripeCheckoutSessionId: "cs_test_initial",
				stripePaymentIntentId: "pi_test_initial",
				amountPaid: 999,
				currency: "USD",
				status: "pending",
			};

			const initialId = await saveTitlePurchase(initialPurchaseData);

			// Update the purchase
			const updatedPurchaseData: TitlePurchaseData = {
				userId: user.id,
				titleId: title.id,
				stripeCheckoutSessionId: "cs_test_updated",
				stripePaymentIntentId: "pi_test_updated",
				amountPaid: 1599,
				currency: "EUR",
				status: "complete",
			};

			const updatedId = await saveTitlePurchase(updatedPurchaseData);

			// Should return the same ID
			expect(updatedId).toBe(initialId);

			// Verify the purchase was updated
			const savedPurchase = await getUserTitlePurchase(user.id, title.id);
			expect(savedPurchase?.amountPaid).toBe(1599);
			expect(savedPurchase?.currency).toBe("EUR");
			expect(savedPurchase?.status).toBe("complete");
		});

		it("should handle null stripe IDs", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			const purchaseData: TitlePurchaseData = {
				userId: user.id,
				titleId: title.id,
				amountPaid: 599,
				currency: "USD",
				status: "pending",
			};

			const purchaseId = await saveTitlePurchase(purchaseData);

			expect(purchaseId).toBeDefined();

			const savedPurchase = await getUserTitlePurchase(user.id, title.id);
			expect(savedPurchase?.stripeCheckoutSessionId).toBeNull();
			expect(savedPurchase?.stripePaymentIntentId).toBeNull();
		});

		it("should handle all purchase statuses", async () => {
			const user = await createTestUser();
			const statuses = ["pending", "complete", "failed", "refunded"] as const;

			for (const status of statuses) {
				const title = await createTestTitle();
				const purchaseData: TitlePurchaseData = {
					userId: user.id,
					titleId: title.id,
					amountPaid: 999,
					currency: "USD",
					status,
				};

				const purchaseId = await saveTitlePurchase(purchaseData);
				expect(purchaseId).toBeDefined();

				const savedPurchase = await getUserTitlePurchase(user.id, title.id);
				expect(savedPurchase?.status).toBe(status);
			}
		});

		it("should set purchasedAt timestamp", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const beforeSave = new Date();

			const purchaseData: TitlePurchaseData = {
				userId: user.id,
				titleId: title.id,
				amountPaid: 999,
				currency: "USD",
				status: "complete",
			};

			await saveTitlePurchase(purchaseData);

			const afterSave = new Date();
			const savedPurchase = await getUserTitlePurchase(user.id, title.id);

			expect(savedPurchase?.purchasedAt).toBeDefined();
			expect(savedPurchase?.purchasedAt.getTime()).toBeGreaterThanOrEqual(
				beforeSave.getTime(),
			);
			expect(savedPurchase?.purchasedAt.getTime()).toBeLessThanOrEqual(
				afterSave.getTime(),
			);
		});
	});

	describe("getUserTitlePurchase", () => {
		it("should return a purchase when it exists", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			const purchase = await createTestTitlePurchase(user.id, title.id, {
				amountPaid: 1999,
				status: "complete",
			});

			const result = await getUserTitlePurchase(user.id, title.id);

			expect(result).toBeDefined();
			expect(result?.id).toBe(purchase.id);
			expect(result?.userId).toBe(user.id);
			expect(result?.titleId).toBe(title.id);
			expect(result?.amountPaid).toBe(1999);
			expect(result?.status).toBe("complete");
		});

		it("should return null when purchase does not exist", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			const result = await getUserTitlePurchase(user.id, title.id);

			expect(result).toBeNull();
		});

		it("should return purchase with all expected fields", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			const _purchase = await createTestTitlePurchase(user.id, title.id);

			const result = await getUserTitlePurchase(user.id, title.id);

			expect(result).toBeDefined();
			expect(result).toHaveProperty("id");
			expect(result).toHaveProperty("userId");
			expect(result).toHaveProperty("titleId");
			expect(result).toHaveProperty("stripeCheckoutSessionId");
			expect(result).toHaveProperty("stripePaymentIntentId");
			expect(result).toHaveProperty("amountPaid");
			expect(result).toHaveProperty("currency");
			expect(result).toHaveProperty("status");
			expect(result).toHaveProperty("purchasedAt");

			expect(typeof result?.id).toBe("number");
			expect(typeof result?.userId).toBe("string");
			expect(typeof result?.titleId).toBe("number");
			expect(typeof result?.amountPaid).toBe("number");
			expect(typeof result?.currency).toBe("string");
			expect(typeof result?.status).toBe("string");
			expect(result?.purchasedAt).toBeInstanceOf(Date);
		});

		it("should not return purchases for different user", async () => {
			const user1 = await createTestUser();
			const user2 = await createTestUser();
			const title = await createTestTitle();

			await createTestTitlePurchase(user1.id, title.id);

			const result = await getUserTitlePurchase(user2.id, title.id);

			expect(result).toBeNull();
		});

		it("should not return purchases for different title", async () => {
			const user = await createTestUser();
			const title1 = await createTestTitle();
			const title2 = await createTestTitle();

			await createTestTitlePurchase(user.id, title1.id);

			const result = await getUserTitlePurchase(user.id, title2.id);

			expect(result).toBeNull();
		});

		it("should handle purchases with null stripe IDs", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			await createTestTitlePurchase(user.id, title.id, {
				stripeCheckoutSessionId: null,
				stripePaymentIntentId: null,
			});

			const result = await getUserTitlePurchase(user.id, title.id);

			expect(result?.stripeCheckoutSessionId).toBeNull();
			expect(result?.stripePaymentIntentId).toBeNull();
		});
	});

	describe("hasUserPurchasedTitle", () => {
		it("should return true when user has purchased title with complete status", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			await createTestTitlePurchase(user.id, title.id, {
				status: "complete",
			});

			const result = await hasUserPurchasedTitle(user.id, title.id);

			expect(result).toBe(true);
		});

		it("should return false when user has not purchased title", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			const result = await hasUserPurchasedTitle(user.id, title.id);

			expect(result).toBe(false);
		});

		it("should return false for pending status", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			await createTestTitlePurchase(user.id, title.id, {
				status: "pending",
			});

			const result = await hasUserPurchasedTitle(user.id, title.id);

			expect(result).toBe(false);
		});

		it("should return false for failed status", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			await createTestTitlePurchase(user.id, title.id, {
				status: "failed",
			});

			const result = await hasUserPurchasedTitle(user.id, title.id);

			expect(result).toBe(false);
		});

		it("should return false for refunded status", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			await createTestTitlePurchase(user.id, title.id, {
				status: "refunded",
			});

			const result = await hasUserPurchasedTitle(user.id, title.id);

			expect(result).toBe(false);
		});

		it("should only check for complete status purchases", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			// Create a pending purchase
			await createTestTitlePurchase(user.id, title.id, {
				status: "pending",
			});

			const result = await hasUserPurchasedTitle(user.id, title.id);

			expect(result).toBe(false);

			// Now create a complete purchase
			const purchaseData: TitlePurchaseData = {
				userId: user.id,
				titleId: title.id,
				amountPaid: 999,
				currency: "USD",
				status: "complete",
			};

			await saveTitlePurchase(purchaseData);

			const resultAfterComplete = await hasUserPurchasedTitle(
				user.id,
				title.id,
			);

			expect(resultAfterComplete).toBe(true);
		});

		it("should return false for other users", async () => {
			const user1 = await createTestUser();
			const user2 = await createTestUser();
			const title = await createTestTitle();

			await createTestTitlePurchase(user1.id, title.id, {
				status: "complete",
			});

			const result = await hasUserPurchasedTitle(user2.id, title.id);

			expect(result).toBe(false);
		});

		it("should return false for other titles", async () => {
			const user = await createTestUser();
			const title1 = await createTestTitle();
			const title2 = await createTestTitle();

			await createTestTitlePurchase(user.id, title1.id, {
				status: "complete",
			});

			const result = await hasUserPurchasedTitle(user.id, title2.id);

			expect(result).toBe(false);
		});
	});

	describe("Integration scenarios", () => {
		it("should save a purchase, retrieve it, and verify with hasUserPurchasedTitle", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			// Initially, user should not have purchased
			let hasPurchased = await hasUserPurchasedTitle(user.id, title.id);
			expect(hasPurchased).toBe(false);

			// Save a purchase
			const purchaseData: TitlePurchaseData = {
				userId: user.id,
				titleId: title.id,
				amountPaid: 1999,
				currency: "USD",
				status: "complete",
			};

			await saveTitlePurchase(purchaseData);

			// Now should be able to retrieve it
			const purchase = await getUserTitlePurchase(user.id, title.id);
			expect(purchase).toBeDefined();
			expect(purchase?.amountPaid).toBe(1999);

			// And verification should succeed
			hasPurchased = await hasUserPurchasedTitle(user.id, title.id);
			expect(hasPurchased).toBe(true);
		});

		it("should update a pending purchase to complete", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			// Create a pending purchase
			const pendingData: TitlePurchaseData = {
				userId: user.id,
				titleId: title.id,
				stripeCheckoutSessionId: "cs_test_pending",
				amountPaid: 1599,
				currency: "USD",
				status: "pending",
			};

			await saveTitlePurchase(pendingData);

			// Verify it's pending
			let hasPurchased = await hasUserPurchasedTitle(user.id, title.id);
			expect(hasPurchased).toBe(false);

			// Update to complete
			const completeData: TitlePurchaseData = {
				userId: user.id,
				titleId: title.id,
				stripeCheckoutSessionId: "cs_test_complete",
				stripePaymentIntentId: "pi_test_complete",
				amountPaid: 1599,
				currency: "USD",
				status: "complete",
			};

			await saveTitlePurchase(completeData);

			// Now should be verified as purchased
			hasPurchased = await hasUserPurchasedTitle(user.id, title.id);
			expect(hasPurchased).toBe(true);

			// And should have updated payment intent
			const purchase = await getUserTitlePurchase(user.id, title.id);
			expect(purchase?.stripePaymentIntentId).toBe("pi_test_complete");
		});

		it("should handle multiple users purchasing the same title", async () => {
			const user1 = await createTestUser();
			const user2 = await createTestUser();
			const title = await createTestTitle();

			// User 1 purchases
			const data1: TitlePurchaseData = {
				userId: user1.id,
				titleId: title.id,
				amountPaid: 1099,
				currency: "USD",
				status: "complete",
			};

			await saveTitlePurchase(data1);

			// User 2 purchases
			const data2: TitlePurchaseData = {
				userId: user2.id,
				titleId: title.id,
				amountPaid: 1599,
				currency: "EUR",
				status: "complete",
			};

			await saveTitlePurchase(data2);

			// Both should show as purchased
			expect(await hasUserPurchasedTitle(user1.id, title.id)).toBe(true);
			expect(await hasUserPurchasedTitle(user2.id, title.id)).toBe(true);

			// Their purchases should be different
			const purchase1 = await getUserTitlePurchase(user1.id, title.id);
			const purchase2 = await getUserTitlePurchase(user2.id, title.id);

			expect(purchase1?.amountPaid).toBe(1099);
			expect(purchase1?.currency).toBe("USD");
			expect(purchase2?.amountPaid).toBe(1599);
			expect(purchase2?.currency).toBe("EUR");
		});

		it("should handle user purchasing multiple titles", async () => {
			const user = await createTestUser();
			const title1 = await createTestTitle();
			const title2 = await createTestTitle();

			// Purchase both titles
			const data1: TitlePurchaseData = {
				userId: user.id,
				titleId: title1.id,
				amountPaid: 999,
				currency: "USD",
				status: "complete",
			};

			const data2: TitlePurchaseData = {
				userId: user.id,
				titleId: title2.id,
				amountPaid: 1499,
				currency: "USD",
				status: "complete",
			};

			await saveTitlePurchase(data1);
			await saveTitlePurchase(data2);

			// Should be purchased for both
			expect(await hasUserPurchasedTitle(user.id, title1.id)).toBe(true);
			expect(await hasUserPurchasedTitle(user.id, title2.id)).toBe(true);

			// Purchases should be separate
			const purchase1 = await getUserTitlePurchase(user.id, title1.id);
			const purchase2 = await getUserTitlePurchase(user.id, title2.id);

			expect(purchase1?.id).not.toBe(purchase2?.id);
			expect(purchase1?.amountPaid).toBe(999);
			expect(purchase2?.amountPaid).toBe(1499);
		});
	});

	describe("Edge cases", () => {
		it("should handle currency changes for same purchase", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			// Initial purchase in USD
			const data1: TitlePurchaseData = {
				userId: user.id,
				titleId: title.id,
				amountPaid: 999,
				currency: "USD",
				status: "pending",
			};

			await saveTitlePurchase(data1);

			// Update to EUR
			const data2: TitlePurchaseData = {
				userId: user.id,
				titleId: title.id,
				amountPaid: 929,
				currency: "EUR",
				status: "complete",
			};

			await saveTitlePurchase(data2);

			const purchase = await getUserTitlePurchase(user.id, title.id);
			expect(purchase?.currency).toBe("EUR");
			expect(purchase?.amountPaid).toBe(929);
		});

		it("should handle very large amounts", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			const largeAmount = 999999;

			const data: TitlePurchaseData = {
				userId: user.id,
				titleId: title.id,
				amountPaid: largeAmount,
				currency: "USD",
				status: "complete",
			};

			await saveTitlePurchase(data);

			const purchase = await getUserTitlePurchase(user.id, title.id);
			expect(purchase?.amountPaid).toBe(largeAmount);
		});

		it("should handle very small amounts", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			const smallAmount = 1;

			const data: TitlePurchaseData = {
				userId: user.id,
				titleId: title.id,
				amountPaid: smallAmount,
				currency: "USD",
				status: "complete",
			};

			await saveTitlePurchase(data);

			const purchase = await getUserTitlePurchase(user.id, title.id);
			expect(purchase?.amountPaid).toBe(smallAmount);
		});
	});
});
