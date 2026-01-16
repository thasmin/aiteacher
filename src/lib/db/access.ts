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

export type ZoneAccessReason =
	| "admin"
	| "free_zone"
	| "purchased"
	| "not_purchased";

export interface ZoneAccessResult {
	hasAccess: boolean;
	reason: ZoneAccessReason;
}

/**
 * Checks if a user has access to a specific zone.
 * Zone 1 is always free. Zones 2+ require a completed purchase or admin role.
 */
export async function checkZoneAccess(
	userId: string | null,
	userRole: string | null,
	titleId: number,
	zoneNum: number,
): Promise<ZoneAccessResult> {
	// Admin users have full access
	if (userRole === "admin") {
		return { hasAccess: true, reason: "admin" };
	}

	// Zone 1 is always free
	if (zoneNum === 1) {
		return { hasAccess: true, reason: "free_zone" };
	}

	// Anonymous users cannot access zones 2+
	if (!userId) {
		return { hasAccess: false, reason: "not_purchased" };
	}

	// Check for completed purchase
	const purchase = await db
		.selectFrom("titlePurchases")
		.select("id")
		.where("userId", "=", userId)
		.where("titleId", "=", titleId)
		.where("status", "=", "complete")
		.executeTakeFirst();

	if (purchase) {
		return { hasAccess: true, reason: "purchased" };
	}

	return { hasAccess: false, reason: "not_purchased" };
}
