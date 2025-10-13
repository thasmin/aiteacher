import type { Page } from "@playwright/test";

export async function loginAsGuest(page: Page) {
	await page.goto("/login");
	await page.waitForLoadState("networkidle");
	const guestButton = page.locator('button:has-text("Continue as Guest")');
	await guestButton.waitFor({ state: "visible", timeout: 10000 });
	await guestButton.click();
	await page.waitForURL(/\/certifications/, { timeout: 15000 });
}
