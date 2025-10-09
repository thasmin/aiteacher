import { expect, test } from "@playwright/test";

test("homepage loads", async ({ page }) => {
	await page.goto("/");
	await expect(page).toHaveTitle(/./);
});

test("login with magic link", async ({ page }) => {
	await page.goto("/login");
	// waits are required to pass in webkit
	await page.waitForTimeout(100);
	await page
		.locator('input[type="email"]')
		.fill(`student${Math.random()}@example.com`);
	const magicLinkButton = page.locator('button:has-text("Magic Link")');
	await page.waitForTimeout(100);
	await magicLinkButton.click();
	await expect(
		page.getByText("Magic link sent! Check your email.").first(),
	).toBeVisible();
});
