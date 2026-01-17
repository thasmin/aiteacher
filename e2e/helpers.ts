import type { Page } from "@playwright/test";
import { e2eDb } from "./db";
import { TEST_USERS } from "./test-constants";

export async function loginAsGuest(page: Page) {
	await page.goto("/login");
	// Wait for the login form to appear
	const guestButton = page.getByRole("button", { name: /Continue as Guest/i });
	await guestButton.waitFor({ state: "visible", timeout: 15000 });
	// Wait for React hydration to ensure the click handler is attached
	await page.waitForTimeout(500);
	// Click and wait for redirect simultaneously to avoid race conditions
	await Promise.all([
		guestButton.click(),
		page.waitForURL(/\/certifications/, { timeout: 30000 }),
	]);
	// Wait for the certifications page to be fully loaded
	// Longer timeout to handle slow server responses
	await page
		.getByText("Certifications", { exact: true })
		.waitFor({ state: "visible", timeout: 30000 });
}

/**
 * Login as a seeded test user by calling the e2e-sign-in endpoint
 */
export async function loginAsUser(page: Page, userId: keyof typeof TEST_USERS) {
	const user = TEST_USERS[userId];

	// Call the e2e-sign-in endpoint to create a real session
	const response = await page.request.post(
		"http://localhost:7342/api/auth/e2e-sign-in",
		{
			data: { userId: user.id },
			headers: { "Content-Type": "application/json" },
		},
	);

	if (!response.ok()) {
		const text = await response.text();
		throw new Error(
			`Failed to login as ${userId}: ${response.status()} ${text}`,
		);
	}
}

/**
 * Login as admin user
 */
export async function loginAsAdmin(page: Page) {
	await loginAsUser(page, "admin");
}

/**
 * Simulate a title purchase by inserting a record directly in the database
 */
export async function simulatePurchase(
	userId: string,
	titleId: number,
	status: "complete" | "pending" | "failed",
) {
	await e2eDb
		.insertInto("titlePurchases")
		.values({
			userId,
			titleId,
			stripeCheckoutSessionId: `e2e-checkout-${Date.now()}`,
			stripePaymentIntentId: `e2e-payment-${Date.now()}`,
			amountPaid: 2999,
			currency: "USD",
			status,
			purchasedAt: new Date(),
		})
		.onConflict((oc) =>
			oc.columns(["userId", "titleId"]).doUpdateSet({ status }),
		)
		.execute();
}

/**
 * Clear a purchase record for a user and title
 */
export async function clearPurchase(userId: string, titleId: number) {
	await e2eDb
		.deleteFrom("titlePurchases")
		.where("userId", "=", userId)
		.where("titleId", "=", titleId)
		.execute();
}

/**
 * Navigate to a title's page
 */
export async function navigateToTitle(page: Page, slug: string) {
	await page.goto(`/certification/${slug}`);
	await page.waitForLoadState("networkidle");
}

/**
 * Navigate to a zone's page
 */
export async function navigateToZone(
	page: Page,
	titleSlug: string,
	zoneSlug: string,
) {
	await page.goto(`/certification/${titleSlug}/zone/${zoneSlug}`);
	// Wait for either the zone content or the locked page to appear
	await Promise.race([
		page.waitForLoadState("networkidle", { timeout: 10000 }),
		page
			.getByTestId("zone-locked-heading")
			.waitFor({ state: "visible", timeout: 10000 }),
		page.locator("h1").first().waitFor({ state: "visible", timeout: 10000 }),
	]).catch(() => {
		// If none of those work, just wait a bit for the page to settle
	});
}

/**
 * Navigate to the todo page
 */
export async function navigateToTodo(page: Page) {
	await page.goto("/todo");
	await page.waitForLoadState("networkidle");
}

/**
 * Clear all ALU progress for all users on a specific ALU
 * Useful for ensuring tests start with fresh state
 */
export async function clearAluProgressForAll(aluSlug: string) {
	// Get the ALU ID from the slug
	const alu = await e2eDb
		.selectFrom("alus")
		.select("id")
		.where("slug", "=", aluSlug)
		.executeTakeFirst();

	if (!alu) return;

	// Delete all answers for sessions on this ALU
	await e2eDb
		.deleteFrom("aluAnswers")
		.where((eb) =>
			eb(
				"sessionId",
				"in",
				eb.selectFrom("aluSessions").select("id").where("aluId", "=", alu.id),
			),
		)
		.execute();

	// Delete all sessions for this ALU
	await e2eDb.deleteFrom("aluSessions").where("aluId", "=", alu.id).execute();
}

/**
 * Clear all ALU progress for a user
 */
export async function clearUserProgress(userId: string) {
	// Delete in correct order for foreign key constraints
	await e2eDb.deleteFrom("kgsAuditLog").where("userId", "=", userId).execute();
	await e2eDb
		.deleteFrom("knowledgeGapScores")
		.where("userId", "=", userId)
		.execute();
	await e2eDb
		.deleteFrom("aluAnswers")
		.where((eb) =>
			eb(
				"sessionId",
				"in",
				eb.selectFrom("aluSessions").select("id").where("userId", "=", userId),
			),
		)
		.execute();
	await e2eDb.deleteFrom("aluSessions").where("userId", "=", userId).execute();
}
