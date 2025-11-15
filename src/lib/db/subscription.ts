import type Stripe from "stripe";
import { notifyBugsnag } from "../../../postgres/utils";
import { toError } from "../errors";
import db from "./db";

export interface SubscriptionData {
	userId: string;
	stripeSubscriptionId: string;
	planType: string;
	status: Stripe.Subscription.Status;
	currentPeriodStart: Date;
	currentPeriodEnd: Date;
	cancellationDate?: Date | null;
	paymentMethodId?: string | null;
}

export const saveSubscription = async (data: SubscriptionData) => {
	try {
		const existingSubscription = await db
			.selectFrom("subscriptions")
			.select("id")
			.where("stripeSubscriptionId", "=", data.stripeSubscriptionId)
			.executeTakeFirst();

		if (existingSubscription) {
			const result = await db
				.updateTable("subscriptions")
				.set({
					planType: data.planType,
					status: data.status,
					currentPeriodStart: data.currentPeriodStart,
					currentPeriodEnd: data.currentPeriodEnd,
					cancellationDate: data.cancellationDate || null,
					paymentMethodId: data.paymentMethodId || null,
					updatedAt: new Date(),
				})
				.where("stripeSubscriptionId", "=", data.stripeSubscriptionId)
				.returning("id")
				.executeTakeFirstOrThrow();

			return result.id;
		}

		const result = await db
			.insertInto("subscriptions")
			.values({
				userId: data.userId,
				stripeSubscriptionId: data.stripeSubscriptionId,
				planType: data.planType,
				status: data.status,
				currentPeriodStart: data.currentPeriodStart,
				currentPeriodEnd: data.currentPeriodEnd,
				cancellationDate: data.cancellationDate || null,
				paymentMethodId: data.paymentMethodId || null,
				updatedAt: new Date(),
			})
			.returning("id")
			.executeTakeFirstOrThrow();

		return result.id;
	} catch (error) {
		notifyBugsnag("Error saving subscription data:", toError(error));
		throw error;
	}
};

export const getUserSubscription = async (userId: string) => {
	try {
		const subscription = await db
			.selectFrom("subscriptions")
			.select([
				"id",
				"userId",
				"stripeSubscriptionId",
				"planType",
				"status",
				"currentPeriodStart",
				"currentPeriodEnd",
				"cancellationDate",
				"paymentMethodId",
				"createdAt",
				"updatedAt",
			])
			.where("userId", "=", userId)
			.orderBy("updatedAt", "desc")
			.limit(1)
			.executeTakeFirst();

		if (!subscription) return null;

		return subscription;
	} catch (error) {
		notifyBugsnag("Error getting user subscription:", toError(error));
		throw error;
	}
};
