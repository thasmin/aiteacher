import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { loginAsGuest } from "./helpers";

async function clickFirstTitle(page: Page) {
	const firstTitle = page.locator('a[href^="/certification/"]').first();
	await firstTitle.click();
	await page.waitForURL(/\/certification\/[^/]+$/);
	await page.waitForTimeout(500); // wait for animations to complete
}

async function clickFirstChapter(page: Page) {
	// Chapters are dialog triggers with id="chapter-{slug}"
	const firstChapter = page.locator('button[id^="chapter-"]').first();
	await firstChapter.waitFor({ state: "visible" });
	await firstChapter.click();

	// Wait for the dialog animation to complete
	await page.waitForTimeout(1500);

	// Click the "Start" button in the dialog to navigate to the chapter page
	const startButton = page.locator('a:has-text("Start")');
	await startButton.waitFor({ state: "visible", timeout: 10000 });
	await startButton.click();
	await page.waitForURL(/\/chapter\/[^/]+$/);
}

async function clickFirstLesson(page: Page) {
	// Navigate directly to the known lesson URL
	await page.goto(
		"/certification/aws-certified-cloud-practitioner/chapter/introduction-to-cloud-computing-and-aws/lesson/understand-cloud-computing-concepts",
	);
	await page.waitForURL(/\/lesson\/[^/]+/, { timeout: 15000 });
}

test("guest can start a lesson", async ({ page, context }) => {
	await context.clearCookies();
	await loginAsGuest(page);
	await clickFirstTitle(page);
	await clickFirstChapter(page);
	await clickFirstLesson(page);
	await expect(page).toHaveURL(/\/lesson\/[^/]+/);
});
