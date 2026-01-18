import { expect, test } from "@playwright/test";
import {
	clearPurchase,
	loginAsUser,
	navigateToTitle,
	navigateToZone,
	simulatePurchase,
} from "./helpers";
import { TEST_TITLE, TEST_USERS, TEST_ZONES } from "./test-constants";

test.describe("Paywall and Purchase Flow", () => {
	test.beforeEach(async ({ context }) => {
		await context.clearCookies();
	});

	test.describe("User Without Purchase", () => {
		test.beforeEach(async ({ page }) => {
			// Ensure no purchase exists for regular user
			await clearPurchase(TEST_USERS.regular.id, TEST_TITLE.id);
			await loginAsUser(page, "regular");
		});

		test("sees lock icons on Zone 2 and Zone 3", async ({ page }) => {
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

		test("clicking locked zone opens paywall with correct info", async ({
			page,
		}) => {
			await navigateToTitle(page, TEST_TITLE.slug);

			// Click on locked Zone 2
			const zone2Card = page.getByTestId("zone-card-2");
			await zone2Card.waitFor({ state: "visible" });
			await zone2Card.click();

			// Paywall should appear with correct info
			const paywallModal = page.getByTestId("paywall-modal");
			await paywallModal.waitFor({ state: "visible" });

			await expect(page.getByTestId("paywall-title")).toContainText(
				TEST_TITLE.name,
			);

			// Check price (2999 cents = $29.99)
			const priceDisplay = TEST_TITLE.price / 100;
			await expect(page.getByTestId("paywall-price")).toContainText(
				`$${priceDisplay}`,
			);

			await expect(page.getByTestId("paywall-purchase-button")).toBeVisible();
		});

		test("direct URL to locked zone shows locked state", async ({ page }) => {
			// First visit the title page to establish the session and verify login worked
			await navigateToTitle(page, TEST_TITLE.slug);
			// Wait for title page to fully load - check for zone cards
			await page.waitForTimeout(500);
			await expect(page.getByTestId("zone-card-1")).toBeVisible({
				timeout: 10000,
			});

			// First verify Zone 1 (free zone) works to confirm zone navigation is functional
			const zone1Url = `/certification/${TEST_TITLE.slug}/zone/${TEST_ZONES.zone1.slug}`;
			await page.goto(zone1Url);
			await page.waitForTimeout(1000);

			// Zone 1 should render normally (check for any h1 or main content)
			await expect(page.locator("main").first()).toBeVisible({
				timeout: 10000,
			});

			// Now navigate to locked Zone 2
			const zone2Url = `/certification/${TEST_TITLE.slug}/zone/${TEST_ZONES.zone2.slug}`;
			await page.goto(zone2Url);
			await page.waitForTimeout(2000);

			// Should show "This Zone is Locked" message
			await expect(page.getByTestId("zone-locked-heading")).toBeVisible({
				timeout: 15000,
			});
		});
	});

	test.describe("Successful Purchase Flow", () => {
		test("zones unlock after simulated purchase", async ({ page }) => {
			// Start with no purchase
			await clearPurchase(TEST_USERS.regular.id, TEST_TITLE.id);
			await loginAsUser(page, "regular");
			await navigateToTitle(page, TEST_TITLE.slug);

			// Verify zones are locked
			const zone2Card = page.getByTestId("zone-card-2");
			await zone2Card.waitFor({ state: "visible" });
			await expect(zone2Card.getByTestId("zone-lock-icon")).toBeVisible();

			// Simulate successful purchase
			await simulatePurchase(TEST_USERS.regular.id, TEST_TITLE.id, "complete");

			// Reload the page to reflect the purchase
			await page.reload();
			await page.waitForLoadState("networkidle");

			// Zone 2 should now be unlocked (no lock icon)
			const zone2CardAfter = page.getByTestId("zone-card-2");
			await zone2CardAfter.waitFor({ state: "visible" });
			await expect(
				zone2CardAfter.getByTestId("zone-lock-icon"),
			).not.toBeVisible();

			// Zone 3 should also be unlocked
			const zone3CardAfter = page.getByTestId("zone-card-3");
			await zone3CardAfter.waitFor({ state: "visible" });
			await expect(
				zone3CardAfter.getByTestId("zone-lock-icon"),
			).not.toBeVisible();
		});

		test("can access Zone 2 content after purchase", async ({ page }) => {
			// Ensure purchase exists
			await simulatePurchase(TEST_USERS.regular.id, TEST_TITLE.id, "complete");
			await loginAsUser(page, "regular");

			// Navigate directly to Zone 2
			await navigateToZone(page, TEST_TITLE.slug, TEST_ZONES.zone2.slug);

			// Should see zone content, not locked state
			await expect(
				page.getByRole("heading", { name: TEST_ZONES.zone2.name }),
			).toBeVisible();
			await expect(page.locator("text=EC2 Fundamentals")).toBeVisible();
		});
	});

	test.describe("Failed Payment", () => {
		test("zones remain locked with failed purchase status", async ({
			page,
		}) => {
			// Start with no purchase
			await clearPurchase(TEST_USERS.regular.id, TEST_TITLE.id);

			// Simulate failed purchase
			await simulatePurchase(TEST_USERS.regular.id, TEST_TITLE.id, "failed");

			await loginAsUser(page, "regular");
			await navigateToTitle(page, TEST_TITLE.slug);

			// Zone 2 should still be locked
			const zone2Card = page.getByTestId("zone-card-2");
			await zone2Card.waitFor({ state: "visible" });
			await expect(zone2Card.getByTestId("zone-lock-icon")).toBeVisible();

			// Zone 3 should still be locked
			const zone3Card = page.getByTestId("zone-card-3");
			await zone3Card.waitFor({ state: "visible" });
			await expect(zone3Card.getByTestId("zone-lock-icon")).toBeVisible();
		});

		test("zones remain locked with pending purchase status", async ({
			page,
		}) => {
			// Start with no purchase
			await clearPurchase(TEST_USERS.regular.id, TEST_TITLE.id);

			// Simulate pending purchase
			await simulatePurchase(TEST_USERS.regular.id, TEST_TITLE.id, "pending");

			await loginAsUser(page, "regular");
			await navigateToTitle(page, TEST_TITLE.slug);

			// Zone 2 should still be locked
			const zone2Card = page.getByTestId("zone-card-2");
			await zone2Card.waitFor({ state: "visible" });
			await expect(zone2Card.getByTestId("zone-lock-icon")).toBeVisible();
		});
	});

	test.describe("Pre-purchased User", () => {
		test("e2e-purchased-user sees all zones unlocked", async ({ page }) => {
			// purchased user has a completed purchase seeded in the database
			await loginAsUser(page, "purchased");
			await navigateToTitle(page, TEST_TITLE.slug);

			// All zones should be unlocked
			for (const zoneNum of [1, 2, 3]) {
				const zoneCard = page.getByTestId(`zone-card-${zoneNum}`);
				await zoneCard.waitFor({ state: "visible" });
				await expect(zoneCard.getByTestId("zone-lock-icon")).not.toBeVisible();
			}
		});
	});
});
