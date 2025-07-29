import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	getUserSubscription,
	saveSubscription,
	type SubscriptionData,
} from "../../../../src/lib/db/subscription";
import { createTestSubscription, createTestUser } from "../../../db/helpers";
import { setupTestDatabase } from "../../../db/setup-test-db";

describe("Database - Subscription", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("saveSubscription", () => {
		it("should create a new subscription when none exists", async () => {
			const user = await createTestUser();
			const subscriptionData: SubscriptionData = {
				userId: user.id,
				stripeSubscriptionId: `${user.id}sub_test_new`,
				planType: "monthly",
				status: "active",
				currentPeriodStart: new Date("2024-01-01"),
				currentPeriodEnd: new Date("2024-02-01"),
				cancellationDate: null,
				paymentMethodId: "pm_test_123",
			};
			const subscriptionId = await saveSubscription(subscriptionData);

			expect(subscriptionId).toBeDefined();
			expect(typeof subscriptionId).toBe("number");

			const savedSubscription = await getUserSubscription(user.id);
			expect(savedSubscription).toMatchObject({
				userId: user.id,
				stripeSubscriptionId: `${user.id}sub_test_new`,
				planType: "monthly",
				status: "active",
				paymentMethodId: "pm_test_123",
			});
		});

		it("should update existing subscription when stripe subscription ID already exists", async () => {
			const user = await createTestUser();
			const existingSubscription = await createTestSubscription(user.id, {
				stripeSubscriptionId: `${user.id}sub_test_existing`,
				planType: "monthly",
				status: "active",
			});
			const updatedData: SubscriptionData = {
				userId: user.id,
				stripeSubscriptionId: `${user.id}sub_test_existing`,
				planType: "yearly",
				status: "past_due",
				currentPeriodStart: new Date("2024-02-01"),
				currentPeriodEnd: new Date("2025-02-01"),
				cancellationDate: new Date("2024-06-01"),
				paymentMethodId: "pm_test_updated",
			};

			const subscriptionId = await saveSubscription(updatedData);

			expect(subscriptionId).toBe(existingSubscription.id);
			const updatedSubscription = await getUserSubscription(user.id);
			expect(updatedSubscription).toMatchObject({
				id: existingSubscription.id,
				userId: user.id,
				stripeSubscriptionId: `${user.id}sub_test_existing`,
				planType: "yearly",
				status: "past_due",
				paymentMethodId: "pm_test_updated",
			});
		});

		it("should handle subscription data with null optional fields", async () => {
			const user = await createTestUser();
			const subscriptionData: SubscriptionData = {
				userId: user.id,
				stripeSubscriptionId: `${user.id}sub_test_null_fields`,
				planType: "monthly",
				status: "active",
				currentPeriodStart: new Date("2024-01-01"),
				currentPeriodEnd: new Date("2024-02-01"),
				cancellationDate: null,
				paymentMethodId: null,
			};

			const subscriptionId = await saveSubscription(subscriptionData);

			expect(subscriptionId).toBeDefined();
			const savedSubscription = await getUserSubscription(user.id);
			expect(savedSubscription).toMatchObject({
				userId: user.id,
				stripeSubscriptionId: `${user.id}sub_test_null_fields`,
				cancellationDate: null,
				paymentMethodId: null,
			});
		});

		it("should handle subscription data with undefined optional fields", async () => {
			const user = await createTestUser();
			const subscriptionData: SubscriptionData = {
				userId: user.id,
				stripeSubscriptionId: `${user.id}sub_test_undefined_fields`,
				planType: "monthly",
				status: "active",
				currentPeriodStart: new Date("2024-01-01"),
				currentPeriodEnd: new Date("2024-02-01"),
			};

			const subscriptionId = await saveSubscription(subscriptionData);

			expect(subscriptionId).toBeDefined();
			const savedSubscription = await getUserSubscription(user.id);
			expect(savedSubscription).toMatchObject({
				userId: user.id,
				stripeSubscriptionId: `${user.id}sub_test_undefined_fields`,
				cancellationDate: null,
				paymentMethodId: null,
			});
		});

		it("should handle different subscription statuses", async () => {
			const user = await createTestUser();
			const statuses = [
				"active",
				"canceled",
				"past_due",
				"trialing",
				"incomplete",
			] as const;

			for (const status of statuses) {
				const subscriptionData: SubscriptionData = {
					userId: user.id,
					stripeSubscriptionId: `sub_test_${status}`,
					planType: "monthly",
					status: status,
					currentPeriodStart: new Date("2024-01-01"),
					currentPeriodEnd: new Date("2024-02-01"),
				};
				const subscriptionId = await saveSubscription(subscriptionData);
				expect(subscriptionId).toBeDefined();
			}
		});

		it("should set updatedAt timestamp when creating new subscription", async () => {
			const user = await createTestUser();
			const beforeSave = new Date();
			const subscriptionData: SubscriptionData = {
				userId: user.id,
				stripeSubscriptionId: `${user.id}sub_test_timestamp`,
				planType: "monthly",
				status: "active",
				currentPeriodStart: new Date("2024-01-01"),
				currentPeriodEnd: new Date("2024-02-01"),
			};

			await saveSubscription(subscriptionData);

			const afterSave = new Date();
			const savedSubscription = await getUserSubscription(user.id);
			expect(savedSubscription?.updatedAt).toBeDefined();
			expect(savedSubscription?.updatedAt.getTime()).toBeGreaterThanOrEqual(
				beforeSave.getTime(),
			);
			expect(savedSubscription?.updatedAt.getTime()).toBeLessThanOrEqual(
				afterSave.getTime(),
			);
		});

		it("should set updatedAt timestamp when updating existing subscription", async () => {
			const user = await createTestUser();
			const existingSubscription = await createTestSubscription(user.id, {
				stripeSubscriptionId: `${user.id}sub_test_update_timestamp`,
			});
			await new Promise((resolve) => setTimeout(resolve, 10));
			const beforeUpdate = new Date();
			const updatedData: SubscriptionData = {
				userId: user.id,
				stripeSubscriptionId: `${user.id}sub_test_update_timestamp`,
				planType: "yearly",
				status: "active",
				currentPeriodStart: new Date("2024-01-01"),
				currentPeriodEnd: new Date("2025-01-01"),
			};

			await saveSubscription(updatedData);

			const afterUpdate = new Date();
			const updatedSubscription = await getUserSubscription(user.id);
			expect(updatedSubscription?.updatedAt).toBeDefined();
			expect(updatedSubscription?.updatedAt.getTime()).toBeGreaterThan(
				existingSubscription.updatedAt.getTime(),
			);
			expect(updatedSubscription?.updatedAt.getTime()).toBeGreaterThanOrEqual(
				beforeUpdate.getTime(),
			);
			expect(updatedSubscription?.updatedAt.getTime()).toBeLessThanOrEqual(
				afterUpdate.getTime(),
			);
		});
	});

	describe("getUserSubscription", () => {
		it("should return user subscription when it exists", async () => {
			const user = await createTestUser();
			const subscription = await createTestSubscription(user.id, {
				stripeSubscriptionId: `${user.id}sub_test_get`,
				planType: "yearly",
				status: "active",
				paymentMethodId: "pm_test_get",
			});

			const result = await getUserSubscription(user.id);

			expect(result).toBeDefined();
			expect(result).toMatchObject({
				id: subscription.id,
				userId: user.id,
				stripeSubscriptionId: `${user.id}sub_test_get`,
				planType: "yearly",
				status: "active",
				paymentMethodId: "pm_test_get",
			});
			expect(result).toHaveProperty("createdAt");
			expect(result).toHaveProperty("updatedAt");
		});

		it("should return null when user has no subscription", async () => {
			const user = await createTestUser();
			const result = await getUserSubscription(user.id);
			expect(result).toBeNull();
		});

		it("should return most recent subscription when user has multiple", async () => {
			const user = await createTestUser();
			await createTestSubscription(user.id, {
				stripeSubscriptionId: `${user.id}sub_test_old`,
				planType: "monthly",
			});
			await new Promise((resolve) => setTimeout(resolve, 10));
			const recentSubscription = await createTestSubscription(user.id, {
				stripeSubscriptionId: `${user.id}sub_test_recent`,
				planType: "yearly",
			});

			const result = await getUserSubscription(user.id);

			expect(result).toBeDefined();
			expect(result?.id).toBe(recentSubscription.id);
			expect(result?.stripeSubscriptionId).toBe(`${user.id}sub_test_recent`);
			expect(result?.planType).toBe("yearly");
		});

		it("should return subscription with all expected fields", async () => {
			const user = await createTestUser();
			await createTestSubscription(user.id);

			const result = await getUserSubscription(user.id);

			expect(result).toBeDefined();
			expect(result).toHaveProperty("id");
			expect(result).toHaveProperty("userId");
			expect(result).toHaveProperty("stripeSubscriptionId");
			expect(result).toHaveProperty("planType");
			expect(result).toHaveProperty("status");
			expect(result).toHaveProperty("currentPeriodStart");
			expect(result).toHaveProperty("currentPeriodEnd");
			expect(result).toHaveProperty("cancellationDate");
			expect(result).toHaveProperty("paymentMethodId");
			expect(result).toHaveProperty("createdAt");
			expect(result).toHaveProperty("updatedAt");

			expect(typeof result?.id).toBe("number");
			expect(typeof result?.userId).toBe("string");
			expect(typeof result?.stripeSubscriptionId).toBe("string");
			expect(typeof result?.planType).toBe("string");
			expect(typeof result?.status).toBe("string");
			expect(result?.currentPeriodStart).toBeInstanceOf(Date);
			expect(result?.currentPeriodEnd).toBeInstanceOf(Date);
			expect(result?.createdAt).toBeInstanceOf(Date);
			expect(result?.updatedAt).toBeInstanceOf(Date);
		});

		it("should not return subscriptions for other users", async () => {
			const user1 = await createTestUser();
			const user2 = await createTestUser();
			await createTestSubscription(user1.id);

			const result = await getUserSubscription(user2.id);

			expect(result).toBeNull();
		});
	});

	describe("error handling", () => {
		it("should handle database errors in saveSubscription", async () => {
			const invalidData: SubscriptionData = {
				userId: "non-existent-user-id",
				stripeSubscriptionId: "sub_test_error",
				planType: "monthly",
				status: "active",
				currentPeriodStart: new Date("2024-01-01"),
				currentPeriodEnd: new Date("2024-02-01"),
			};
			await expect(saveSubscription(invalidData)).rejects.toThrow();
		});

		it("should handle database errors in getUserSubscription", async () => {
			const result = await getUserSubscription("non-existent-user-id");
			expect(result).toBeNull();
		});
	});
});
