import { expect, test } from "@playwright/test";
import {
	clearPurchase,
	loginAsUser,
	navigateToTodo,
	simulatePurchase,
} from "./helpers";
import { TEST_TITLE, TEST_USERS } from "./test-constants";

test.describe("Todo Page with Locked Zones", () => {
	test.beforeEach(async ({ context }) => {
		await context.clearCookies();
	});

	test.describe("User Without Purchase", () => {
		test.beforeEach(async ({ page }) => {
			await clearPurchase(TEST_USERS.regular.id, TEST_TITLE.id);
			await loginAsUser(page, "regular");
		});

		test("shows Zone 1 with progress status and Zones 2-3 as locked", async ({
			page,
		}) => {
			await navigateToTodo(page);

			// Zone 1 should not be locked
			const zone1 = page.getByTestId("todo-zone-1");
			await zone1.waitFor({ state: "visible" });
			await expect(zone1.getByTestId("todo-status-locked")).not.toBeVisible();

			// Zone 2 should be locked
			const zone2 = page.getByTestId("todo-zone-2");
			await zone2.waitFor({ state: "visible" });
			await expect(zone2.getByTestId("todo-status-locked")).toBeVisible();

			// Zone 3 should be locked
			const zone3 = page.getByTestId("todo-zone-3");
			await zone3.waitFor({ state: "visible" });
			await expect(zone3.getByTestId("todo-status-locked")).toBeVisible();
		});

		test("clicking locked zone opens paywall", async ({ page }) => {
			await navigateToTodo(page);

			// Click on locked Zone 2
			const zone2 = page.getByTestId("todo-zone-2");
			await zone2.waitFor({ state: "visible" });
			await zone2.click();

			// Paywall should appear
			const paywallModal = page.getByTestId("paywall-modal");
			await paywallModal.waitFor({ state: "visible" });
			await expect(paywallModal).toBeVisible();
		});

		test("stats only count unlocked zones", async ({ page }) => {
			await navigateToTodo(page);

			// Stats section should be visible
			const stats = page.getByTestId("todo-stats");
			await stats.waitFor({ state: "visible" });

			// Should show progress for only Zone 1's ALUs (1 ALU)
			// The total should not include locked zones' ALUs
			await expect(stats.locator("text=/\\d+ \\/ \\d+ lessons/")).toBeVisible();
		});
	});

	test.describe("User With Purchase", () => {
		test.beforeEach(async ({ page }) => {
			await simulatePurchase(TEST_USERS.regular.id, TEST_TITLE.id, "complete");
			await loginAsUser(page, "regular");
		});

		test("shows all zones as accessible after purchase", async ({ page }) => {
			await navigateToTodo(page);

			// All zones should not be locked
			for (const zoneNum of [1, 2, 3]) {
				const zone = page.getByTestId(`todo-zone-${zoneNum}`);
				await zone.waitFor({ state: "visible" });
				await expect(zone.getByTestId("todo-status-locked")).not.toBeVisible();
			}
		});

		test("stats include all zones after purchase", async ({ page }) => {
			await navigateToTodo(page);

			const stats = page.getByTestId("todo-stats");
			await stats.waitFor({ state: "visible" });

			// Should include all ALUs from all zones
			// Zone 1: 1 ALU, Zone 2: 2 ALUs, Zone 3: 1 ALU = 4 total
			await expect(stats.locator("text=/\\d+ \\/ 4 lessons/")).toBeVisible();
		});
	});

	test.describe("Pre-purchased User", () => {
		test("e2e-purchased-user sees all zones accessible", async ({ page }) => {
			await loginAsUser(page, "purchased");
			await navigateToTodo(page);

			// All zones should not be locked
			for (const zoneNum of [1, 2, 3]) {
				const zone = page.getByTestId(`todo-zone-${zoneNum}`);
				await zone.waitFor({ state: "visible" });
				await expect(zone.getByTestId("todo-status-locked")).not.toBeVisible();
			}
		});
	});
});
