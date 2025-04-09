import { sql } from "bun";
import type Stripe from "stripe";

export interface SubscriptionData {
	userId: number;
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
		const existingSubscriptions: { id: number }[] = await sql`
      SELECT id FROM subscriptions WHERE stripe_subscription_id = ${data.stripeSubscriptionId}
    `;

		if (existingSubscriptions.length > 0) {
			const result = await sql`
        UPDATE subscriptions SET
          plan_type = ${data.planType},
          status = ${data.status},
          current_period_start = ${data.currentPeriodStart},
          current_period_end = ${data.currentPeriodEnd},
          cancellation_date = ${data.cancellationDate || null},
          payment_method_id = ${data.paymentMethodId || null},
          updated_at = CURRENT_TIMESTAMP
        WHERE stripe_subscription_id = ${data.stripeSubscriptionId}
        RETURNING id
      `;
			return result[0].id;
		}

		const result = await sql`
        INSERT INTO subscriptions (
          user_id,
          stripe_subscription_id,
          plan_type,
          status,
          current_period_start,
          current_period_end,
          cancellation_date,
          payment_method_id,
        ) VALUES (
          ${data.userId},
          ${data.stripeSubscriptionId},
          ${data.planType},
          ${data.status},
          ${data.currentPeriodStart},
          ${data.currentPeriodEnd},
          ${data.cancellationDate || null},
          ${data.paymentMethodId || null},
        )
        RETURNING id
      `;
		return result[0].id;
	} catch (error) {
		console.error("Error saving subscription data:", error);
		throw error;
	}
};

interface UserSubscriptionData {
	id: number;
	user_id: number;
	stripe_subscription_id: string;
	plan_type: string;
	status: Stripe.Subscription.Status;
	current_period_start: Date;
	current_period_end: Date;
	cancellation_date: Date | null;
	payment_method_id: string | null;
	created_at: Date;
	updated_at: Date;
}

export const getUserSubscription = async (userId: number) => {
	try {
		const subscriptions: UserSubscriptionData[] = await sql`
      SELECT 
        id,
        user_id,
        stripe_subscription_id,
        plan_type,
        status,
        current_period_start,
        current_period_end,
        cancellation_date,
        payment_method_id,
        created_at,
        updated_at
      FROM subscriptions
      WHERE user_id = ${userId}
      ORDER BY updated_at DESC
      LIMIT 1
    `;
		if (subscriptions.length === 0) return null;

		const sub = subscriptions[0];
		return {
			id: sub.id,
			userId: sub.user_id,
			stripeSubscriptionId: sub.stripe_subscription_id,
			planType: sub.plan_type,
			status: sub.status,
			currentPeriodStart: sub.current_period_start,
			currentPeriodEnd: sub.current_period_end,
			cancellationDate: sub.cancellation_date,
			paymentMethodId: sub.payment_method_id,
			createdAt: sub.created_at,
			updatedAt: sub.updated_at,
		};
	} catch (error) {
		console.error("Error getting user subscription:", error);
		throw error;
	}
};
