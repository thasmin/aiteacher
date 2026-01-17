import { expect, test } from "@playwright/test";
import { loginAsAdmin, navigateToTitle, navigateToZone } from "./helpers";
import { TEST_TITLE, TEST_ZONES } from "./test-constants";

test.describe("Admin User Access", () => {
	test.beforeEach(async ({ page, context }) => {
		await context.clearCookies();
		await loginAsAdmin(page);
	});

	test("admin sees all zones unlocked without purchase", async ({ page }) => {
		await navigateToTitle(page, TEST_TITLE.slug);

		// All zones should be unlocked (no lock icons)
		for (const zoneNum of [1, 2, 3]) {
			const zoneCard = page.getByTestId(`zone-card-${zoneNum}`);
			await zoneCard.waitFor({ state: "visible" });
			await expect(zoneCard.getByTestId("zone-lock-icon")).not.toBeVisible();
		}
	});

	test("admin can access Zone 2 content directly", async ({ page }) => {
		await navigateToZone(page, TEST_TITLE.slug, TEST_ZONES.zone2.slug);

		// Should see zone content (use heading to be specific)
		await expect(
			page.getByRole("heading", { name: TEST_ZONES.zone2.name }),
		).toBeVisible();
		await expect(page.locator("text=EC2 Fundamentals")).toBeVisible();
	});

	test("admin can access Zone 3 content directly", async ({ page }) => {
		await navigateToZone(page, TEST_TITLE.slug, TEST_ZONES.zone3.slug);

		// Should see zone content (use heading to be specific)
		await expect(
			page.getByRole("heading", { name: TEST_ZONES.zone3.name }),
		).toBeVisible();
		await expect(page.locator("text=IAM Basics")).toBeVisible();
	});

	test("admin does not see paywall when clicking zones", async ({ page }) => {
		await navigateToTitle(page, TEST_TITLE.slug);

		// Click Zone 2 card
		const zone2Card = page.getByTestId("zone-card-2");
		await zone2Card.waitFor({ state: "visible" });
		await zone2Card.click();

		// Should navigate to zone page, not show paywall
		await page.waitForURL(/zone\/aws-core-services/);

		// Paywall should not be visible
		const paywallModal = page.getByTestId("paywall-modal");
		await expect(paywallModal).not.toBeVisible();

		// Should see zone content
		await expect(
			page.getByRole("heading", { name: TEST_ZONES.zone2.name }),
		).toBeVisible();
	});
});
