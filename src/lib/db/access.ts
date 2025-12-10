import db from "./db";

/**
 * Checks if a user has access to a title through purchase or subscription
 */
export async function checkTitleAccess(userId: string, titleId: number) {
	const [hasPurchase, hasSubscription] = await Promise.all([
		db
			.selectFrom("titlePurchases")
			.select("id")
			.where("userId", "=", userId)
			.where("titleId", "=", titleId)
			.where("status", "=", "complete")
			.executeTakeFirst(),
		db
			.selectFrom("subscriptions")
			.select("id")
			.where("userId", "=", userId)
			.where("status", "=", "active")
			.executeTakeFirst(),
	]);

	return {
		hasPurchase: !!hasPurchase,
		hasSubscription: !!hasSubscription,
	};
}
