import { expect, test } from "@playwright/test";

test("Navigate through course flow", async ({ page }) => {
	page.on("console", (msg) => console.log(`PAGE LOG: ${msg.text()}`));

	await page.goto("/login");

	const guestButton = page.locator("button", { hasText: "Continue as Guest" });
	await expect(guestButton).toBeVisible();
	await guestButton.click();
	await page.waitForTimeout(2000);

	await page.goto("/titles");
	await page.waitForSelector('a[href^="/title/"]');
	const firstCourse = page.locator('a[href^="/title/"]').first();
	await expect(firstCourse).toBeVisible();
	await firstCourse.click();

	await page.waitForSelector('button[id^="chapter-"]');
	const firstChapter = page.locator('button[id^="chapter-"]').first();
	await expect(firstChapter).toBeVisible({ timeout: 5000 });
	await firstChapter.click();
	await page.waitForTimeout(2000);

	const startButton = page.locator('a:has-text("Start")');
	await startButton.isVisible();
	await startButton.click();
	await expect(
		page.locator("h2", { hasText: "Assess your knowledge" }),
	).toBeVisible();
});
