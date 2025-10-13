import { expect, test } from "@playwright/test";

test("homepage loads", async ({ page }) => {
	await page.goto("/");
	await expect(page).toHaveTitle(/./);
});

test("login with magic link", async ({ page }) => {
	await page.goto("/login");
	await page.waitForLoadState("networkidle");

	const emailInput = page.locator('input[type="email"]');
	await emailInput.waitFor({ state: "visible" });
	await emailInput.fill(`student${Math.random()}@example.com`);

	const magicLinkButton = page.locator('button:has-text("Magic Link")');
	await magicLinkButton.waitFor({ state: "visible" });
	await expect(magicLinkButton).toBeEnabled();
	await magicLinkButton.click();

	await expect(
		page.getByText("Magic link sent! Check your email.").first(),
	).toBeVisible({ timeout: 10000 });
});
