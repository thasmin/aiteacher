import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	checkTitleAccess,
	checkZoneAccess,
} from "../../../../src/lib/db/access";
import {
	createTestSubscription,
	createTestTitle,
	createTestTitlePurchase,
	createTestUser,
} from "../../../db/helpers";
import { setupTestDatabase } from "../../../db/setup-test-db";

describe("Database - Access", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("checkTitleAccess", () => {
		it("should return false for both when user has no purchase or subscription", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			const result = await checkTitleAccess(user.id, title.id);

			expect(result).toEqual({
				hasPurchase: false,
				hasSubscription: false,
			});
		});

		it("should return true for hasPurchase when user has completed purchase", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			await createTestTitlePurchase(user.id, title.id, {
				status: "complete",
			});

			const result = await checkTitleAccess(user.id, title.id);

			expect(result).toEqual({
				hasPurchase: true,
				hasSubscription: false,
			});
		});

		it("should return false for hasPurchase when purchase is pending", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			await createTestTitlePurchase(user.id, title.id, {
				status: "pending",
			});

			const result = await checkTitleAccess(user.id, title.id);

			expect(result).toEqual({
				hasPurchase: false,
				hasSubscription: false,
			});
		});

		it("should return false for hasPurchase when purchase is failed", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			await createTestTitlePurchase(user.id, title.id, {
				status: "failed",
			});

			const result = await checkTitleAccess(user.id, title.id);

			expect(result).toEqual({
				hasPurchase: false,
				hasSubscription: false,
			});
		});

		it("should return false for hasPurchase when purchase is refunded", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			await createTestTitlePurchase(user.id, title.id, {
				status: "refunded",
			});

			const result = await checkTitleAccess(user.id, title.id);

			expect(result).toEqual({
				hasPurchase: false,
				hasSubscription: false,
			});
		});

		it("should return true for hasSubscription when user has active subscription", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			await createTestSubscription(user.id, {
				status: "active",
			});

			const result = await checkTitleAccess(user.id, title.id);

			expect(result).toEqual({
				hasPurchase: false,
				hasSubscription: true,
			});
		});

		it("should return false for hasSubscription when subscription is canceled", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			await createTestSubscription(user.id, {
				status: "canceled",
			});

			const result = await checkTitleAccess(user.id, title.id);

			expect(result).toEqual({
				hasPurchase: false,
				hasSubscription: false,
			});
		});

		it("should return false for hasSubscription when subscription is past_due", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			await createTestSubscription(user.id, {
				status: "past_due",
			});

			const result = await checkTitleAccess(user.id, title.id);

			expect(result).toEqual({
				hasPurchase: false,
				hasSubscription: false,
			});
		});

		it("should return false for hasSubscription when subscription is incomplete", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			await createTestSubscription(user.id, {
				status: "incomplete",
			});

			const result = await checkTitleAccess(user.id, title.id);

			expect(result).toEqual({
				hasPurchase: false,
				hasSubscription: false,
			});
		});

		it("should return true for both when user has purchase and subscription", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			await createTestTitlePurchase(user.id, title.id, {
				status: "complete",
			});
			await createTestSubscription(user.id, {
				status: "active",
			});

			const result = await checkTitleAccess(user.id, title.id);

			expect(result).toEqual({
				hasPurchase: true,
				hasSubscription: true,
			});
		});

		it("should return false for hasPurchase when user has purchase for different title", async () => {
			const user = await createTestUser();
			const title1 = await createTestTitle();
			const title2 = await createTestTitle();
			await createTestTitlePurchase(user.id, title1.id, {
				status: "complete",
			});

			const result = await checkTitleAccess(user.id, title2.id);

			expect(result).toEqual({
				hasPurchase: false,
				hasSubscription: false,
			});
		});

		it("should check subscription regardless of title (subscription grants access to all)", async () => {
			const user = await createTestUser();
			const title1 = await createTestTitle();
			const title2 = await createTestTitle();
			await createTestSubscription(user.id, {
				status: "active",
			});

			const result1 = await checkTitleAccess(user.id, title1.id);
			const result2 = await checkTitleAccess(user.id, title2.id);

			expect(result1).toEqual({
				hasPurchase: false,
				hasSubscription: true,
			});
			expect(result2).toEqual({
				hasPurchase: false,
				hasSubscription: true,
			});
		});

		it("should not return access for different user", async () => {
			const user1 = await createTestUser();
			const user2 = await createTestUser();
			const title = await createTestTitle();
			await createTestTitlePurchase(user1.id, title.id, {
				status: "complete",
			});
			await createTestSubscription(user1.id, {
				status: "active",
			});

			const result = await checkTitleAccess(user2.id, title.id);

			expect(result).toEqual({
				hasPurchase: false,
				hasSubscription: false,
			});
		});

		it("should handle concurrent calls efficiently with Promise.all", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			await createTestTitlePurchase(user.id, title.id, {
				status: "complete",
			});
			await createTestSubscription(user.id, {
				status: "active",
			});

			// Multiple concurrent calls should all return the same result
			const results = await Promise.all([
				checkTitleAccess(user.id, title.id),
				checkTitleAccess(user.id, title.id),
				checkTitleAccess(user.id, title.id),
			]);

			results.forEach((result) => {
				expect(result).toEqual({
					hasPurchase: true,
					hasSubscription: true,
				});
			});
		});
	});

	describe("checkZoneAccess", () => {
		it("should return hasAccess true with reason admin for admin users", async () => {
			const title = await createTestTitle();

			const result = await checkZoneAccess("user-id", "admin", title.id, 2);

			expect(result).toEqual({
				hasAccess: true,
				reason: "admin",
			});
		});

		it("should return hasAccess true with reason free_zone for zone 1", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			const result = await checkZoneAccess(user.id, "student", title.id, 1);

			expect(result).toEqual({
				hasAccess: true,
				reason: "free_zone",
			});
		});

		it("should return hasAccess false for zone 2+ without purchase", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			const result = await checkZoneAccess(user.id, "student", title.id, 2);

			expect(result).toEqual({
				hasAccess: false,
				reason: "not_purchased",
			});
		});

		it("should return hasAccess true with reason purchased for zone 2+ with completed purchase", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			await createTestTitlePurchase(user.id, title.id, { status: "complete" });

			const result = await checkZoneAccess(user.id, "student", title.id, 2);

			expect(result).toEqual({
				hasAccess: true,
				reason: "purchased",
			});
		});

		it("should return hasAccess false for zone 2+ with pending purchase", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			await createTestTitlePurchase(user.id, title.id, { status: "pending" });

			const result = await checkZoneAccess(user.id, "student", title.id, 2);

			expect(result).toEqual({
				hasAccess: false,
				reason: "not_purchased",
			});
		});

		it("should return hasAccess false for anonymous users on zone 2+", async () => {
			const title = await createTestTitle();

			const result = await checkZoneAccess(null, null, title.id, 2);

			expect(result).toEqual({
				hasAccess: false,
				reason: "not_purchased",
			});
		});

		it("should return hasAccess true for anonymous users on zone 1", async () => {
			const title = await createTestTitle();

			const result = await checkZoneAccess(null, null, title.id, 1);

			expect(result).toEqual({
				hasAccess: true,
				reason: "free_zone",
			});
		});

		it("should check purchase for correct title only", async () => {
			const user = await createTestUser();
			const title1 = await createTestTitle();
			const title2 = await createTestTitle();
			await createTestTitlePurchase(user.id, title1.id, { status: "complete" });

			// User has purchase for title1 but not title2
			const result1 = await checkZoneAccess(user.id, "student", title1.id, 2);
			const result2 = await checkZoneAccess(user.id, "student", title2.id, 2);

			expect(result1.hasAccess).toBe(true);
			expect(result2.hasAccess).toBe(false);
		});
	});
});
