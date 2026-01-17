import { expect, test } from "@playwright/test";
import { loginAsGuest, navigateToTitle } from "./helpers";
import { TEST_TITLE, TEST_ZONES } from "./test-constants";

test.describe("Anonymous User Experience", () => {
	test.beforeEach(async ({ context }) => {
		await context.clearCookies();
	});

	test("can see titles on certifications page", async ({ page }) => {
		await loginAsGuest(page);
		await expect(page.locator(`text=${TEST_TITLE.name}`)).toBeVisible();
	});

	test("can access Zone 1 content", async ({ page }) => {
		await loginAsGuest(page);
		await navigateToTitle(page, TEST_TITLE.slug);

		// Click on Zone 1 card
		const zone1Card = page.getByTestId("zone-card-1");
		await zone1Card.waitFor({ state: "visible" });
		await zone1Card.click();

		// Should navigate to Zone 1 detail page
		await page.waitForURL(/zone\/cloud-fundamentals/);
		await expect(
			page.getByRole("heading", { name: TEST_ZONES.zone1.name }),
		).toBeVisible();
	});

	test("sees lock icons on Zone 2 and Zone 3", async ({ page }) => {
		await loginAsGuest(page);
		await navigateToTitle(page, TEST_TITLE.slug);

		// Zone 1 should not have a lock icon
		const zone1Card = page.getByTestId("zone-card-1");
		await zone1Card.waitFor({ state: "visible" });
		await expect(zone1Card.getByTestId("zone-lock-icon")).not.toBeVisible();

		// Zone 2 should have a lock icon
		const zone2Card = page.getByTestId("zone-card-2");
		await zone2Card.waitFor({ state: "visible" });
		await expect(zone2Card.getByTestId("zone-lock-icon")).toBeVisible();

		// Zone 3 should have a lock icon
		const zone3Card = page.getByTestId("zone-card-3");
		await zone3Card.waitFor({ state: "visible" });
		await expect(zone3Card.getByTestId("zone-lock-icon")).toBeVisible();
	});

	test("clicking locked zone opens paywall", async ({ page }) => {
		await loginAsGuest(page);
		await navigateToTitle(page, TEST_TITLE.slug);

		// Click on locked Zone 2
		const zone2Card = page.getByTestId("zone-card-2");
		await zone2Card.waitFor({ state: "visible" });
		await zone2Card.click();

		// Paywall modal should appear
		const paywallModal = page.getByTestId("paywall-modal");
		await paywallModal.waitFor({ state: "visible" });
		await expect(paywallModal).toBeVisible();

		// Check paywall content
		await expect(page.getByTestId("paywall-title")).toContainText(
			TEST_TITLE.name,
		);
		await expect(page.getByTestId("paywall-price")).toBeVisible();
		await expect(page.getByTestId("paywall-purchase-button")).toBeVisible();
	});

	test("can close paywall", async ({ page }) => {
		await loginAsGuest(page);
		await navigateToTitle(page, TEST_TITLE.slug);

		// Open paywall
		const zone2Card = page.getByTestId("zone-card-2");
		await zone2Card.waitFor({ state: "visible" });
		await zone2Card.click();

		// Verify paywall is open
		const paywallModal = page.getByTestId("paywall-modal");
		await paywallModal.waitFor({ state: "visible" });

		// Close paywall
		const closeButton = page.getByTestId("paywall-close");
		await closeButton.click();

		// Verify paywall is closed
		await expect(paywallModal).not.toBeVisible();
	});
});
