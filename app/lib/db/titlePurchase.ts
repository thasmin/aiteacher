import { sql } from "bun";

export interface TitlePurchaseData {
	userId: number;
	titleId: number;
	stripeCheckoutSessionId?: string;
	stripePaymentIntentId?: string;
	amountPaid: number;
	currency: string;
	status: "pending" | "complete" | "failed" | "refunded";
}

export interface TitlePurchase {
	id: number;
	userId: number;
	titleId: number;
	stripeCheckoutSessionId: string | null;
	stripePaymentIntentId: string | null;
	amountPaid: number;
	currency: string;
	status: "pending" | "complete" | "failed" | "refunded";
	purchasedAt: Date;
}

export const saveTitlePurchase = async (
	data: TitlePurchaseData,
): Promise<number> => {
	try {
		const existingPurchases: { id: number }[] = await sql`
      SELECT id FROM title_purchases WHERE user_id = ${data.userId} AND title_id = ${data.titleId}
    `;
		if (existingPurchases.length > 0) {
			const result = await sql`
        UPDATE title_purchases SET
          stripe_checkout_session_id = ${data.stripeCheckoutSessionId || null},
          stripe_payment_intent_id = ${data.stripePaymentIntentId || null},
          amount_paid = ${data.amountPaid},
          currency = ${data.currency},
          status = ${data.status},
          purchased_at = CURRENT_TIMESTAMP
        WHERE id = ${existingPurchases[0].id}
        RETURNING id
      `;
			return result[0].id;
		}

		const result = await sql`
      INSERT INTO title_purchases(
        user_id, title_id, stripe_checkout_session_id, stripe_payment_intent_id, amount_paid, currency, status
      ) VALUES (
        ${data.userId},
        ${data.titleId},
        ${data.stripeCheckoutSessionId || null},
        ${data.stripePaymentIntentId || null},
        ${data.amountPaid},
        ${data.currency},
        ${data.status}
      )
      RETURNING id
    `;
		return result[0].id;
	} catch (error) {
		console.error("Error saving title purchase data:", error);
		throw error;
	}
};

export const getUserTitlePurchases = async (
	userId: number,
): Promise<TitlePurchase[]> => {
	try {
		const purchases = await sql`
      SELECT id, user_id, title_id, stripe_checkout_session_id, stripe_payment_intent_id, amount_paid, currency, status, purchased_at
      FROM title_purchases WHERE user_id = ${userId}
    `;
		return purchases.map((p: Record<string, unknown>) => ({
			id: p.id,
			userId: p.user_id,
			titleId: p.title_id,
			stripeCheckoutSessionId: p.stripe_checkout_session_id,
			stripePaymentIntentId: p.stripe_payment_intent_id,
			amountPaid: p.amount_paid,
			currency: p.currency,
			status: p.status,
			purchasedAt: p.purchased_at,
		}));
	} catch (error) {
		console.error("Error getting user title purchases:", error);
		throw error;
	}
};

export const getUserTitlePurchase = async (
	userId: number,
	titleId: number,
): Promise<TitlePurchase | null> => {
	try {
		const purchases = await sql`
      SELECT id, user_id, title_id, stripe_checkout_session_id, stripe_payment_intent_id, amount_paid, currency, status, purchased_at
      FROM title_purchases WHERE user_id = ${userId} AND title_id = ${titleId}
    `;
		if (purchases.length === 0) return null;
		const p = purchases[0];
		return {
			id: p.id,
			userId: p.user_id,
			titleId: p.title_id,
			stripeCheckoutSessionId: p.stripe_checkout_session_id,
			stripePaymentIntentId: p.stripe_payment_intent_id,
			amountPaid: p.amount_paid,
			currency: p.currency,
			status: p.status,
			purchasedAt: p.purchased_at,
		};
	} catch (error) {
		console.error("Error getting user title purchase:", error);
		throw error;
	}
};

export const hasUserPurchasedTitle = async (
	userId: number,
	titleId: number,
): Promise<boolean> => {
	try {
		// TODO: change to select exists
		const purchases = await sql`
      SELECT id FROM title_purchases WHERE user_id = ${userId} AND title_id = ${titleId} AND status = 'complete'
    `;
		return purchases.length > 0;
	} catch (error) {
		console.error("Error checking if user purchased title:", error);
		throw error;
	}
};

export const updateTitlePurchaseStatus = async (
	checkoutSessionId: string,
	status: "complete" | "failed" | "refunded",
	paymentIntentId?: string,
): Promise<boolean> => {
	try {
		let result: { id: number }[];
		if (paymentIntentId) {
			result = await sql`
				UPDATE title_purchases SET
					status = ${status},
					stripe_payment_intent_id = ${paymentIntentId}
				WHERE stripe_checkout_session_id = ${checkoutSessionId}
				RETURNING id
			`;
		} else {
			result = await sql`
				UPDATE title_purchases SET status = ${status}
				WHERE stripe_checkout_session_id = ${checkoutSessionId}
				RETURNING id
			`;
		}
		return result.length > 0;
	} catch (error) {
		console.error("Error updating title purchase status:", error);
		throw error;
	}
};
