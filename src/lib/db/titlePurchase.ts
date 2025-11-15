import { notifyBugsnag } from "../../../postgres/utils";
import { toError } from "../errors";
import db from "./db";

export interface TitlePurchaseData {
	userId: string;
	titleId: number;
	stripeCheckoutSessionId?: string;
	stripePaymentIntentId?: string;
	amountPaid: number;
	currency: string;
	status: "pending" | "complete" | "failed" | "refunded";
}

export interface TitlePurchase {
	id: number;
	userId: string;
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
		const existingPurchase = await db
			.selectFrom("titlePurchases")
			.select("id")
			.where("userId", "=", data.userId)
			.where("titleId", "=", data.titleId)
			.executeTakeFirst();

		if (existingPurchase) {
			const result = await db
				.updateTable("titlePurchases")
				.set({
					stripeCheckoutSessionId: data.stripeCheckoutSessionId || null,
					stripePaymentIntentId: data.stripePaymentIntentId || null,
					amountPaid: data.amountPaid,
					currency: data.currency,
					status: data.status,
					purchasedAt: new Date(),
				})
				.where("id", "=", existingPurchase.id)
				.returning("id")
				.executeTakeFirstOrThrow();

			return result.id;
		}

		const result = await db
			.insertInto("titlePurchases")
			.values({
				userId: data.userId,
				titleId: data.titleId,
				stripeCheckoutSessionId: data.stripeCheckoutSessionId || null,
				stripePaymentIntentId: data.stripePaymentIntentId || null,
				amountPaid: data.amountPaid,
				currency: data.currency,
				status: data.status,
				purchasedAt: new Date(),
			})
			.returning("id")
			.executeTakeFirstOrThrow();

		return result.id;
	} catch (error) {
		notifyBugsnag("Error saving title purchase data:", toError(error));
		throw error;
	}
};

/*
// commenting out until stripe functionality is finalized
export const getUserTitlePurchases = async (
	userId: string,
): Promise<TitlePurchase[]> => {
	try {
		const purchases = await db
			.selectFrom("titlePurchases")
			.select([
				"id",
				"userId",
				"titleId",
				"stripeCheckoutSessionId",
				"stripePaymentIntentId",
				"amountPaid",
				"currency",
				"status",
				"purchasedAt",
			])
			.where("userId", "=", userId)
			.execute();

		return purchases as unknown as TitlePurchase[];
	} catch (error) {
		notifyBugsnag("Error getting user title purchases:", error);
		throw error;
	}
};
*/

export const getUserTitlePurchase = async (
	userId: string,
	titleId: number,
): Promise<TitlePurchase | null> => {
	try {
		const purchase = await db
			.selectFrom("titlePurchases")
			.select([
				"id",
				"userId",
				"titleId",
				"stripeCheckoutSessionId",
				"stripePaymentIntentId",
				"amountPaid",
				"currency",
				"status",
				"purchasedAt",
			])
			.where("userId", "=", userId)
			.where("titleId", "=", titleId)
			.executeTakeFirst();

		if (!purchase) return null;
		return purchase as unknown as TitlePurchase;
	} catch (error) {
		notifyBugsnag("Error getting user title purchase:", toError(error));
		throw error;
	}
};

export const hasUserPurchasedTitle = async (
	userId: string,
	titleId: number,
): Promise<boolean> => {
	try {
		// Using exists query
		const exists = await db
			.selectFrom("titlePurchases")
			.select(db.fn.countAll().as("count"))
			.where("userId", "=", userId)
			.where("titleId", "=", titleId)
			.where("status", "=", "complete")
			.executeTakeFirstOrThrow();

		return (exists.count as number) > 0;
	} catch (error) {
		notifyBugsnag("Error checking if user purchased title:", toError(error));
		throw error;
	}
};

/*
// commenting out until stripe functionality is finalized
export const updateTitlePurchaseStatus = async (
	checkoutSessionId: string,
	status: "complete" | "failed" | "refunded",
	paymentIntentId?: string,
): Promise<boolean> => {
	try {
		const updateData = paymentIntentId
			? { status, stripePaymentIntentId: paymentIntentId }
			: { status };

		const result = await db
			.updateTable("titlePurchases")
			.set(updateData)
			.where("stripeCheckoutSessionId", "=", checkoutSessionId)
			.returning("id")
			.execute();

		return result.length > 0;
	} catch (error) {
		notifyBugsnag("Error updating title purchase status:", error);
		throw error;
	}
};
*/
