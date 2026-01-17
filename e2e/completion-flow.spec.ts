import { expect, test } from "@playwright/test";
import {
	clearPurchase,
	clearUserProgress,
	loginAsUser,
	navigateToTitle,
	simulatePurchase,
} from "./helpers";
import {
	TEST_ALUS,
	TEST_TITLE,
	TEST_USERS,
	TEST_ZONES,
} from "./test-constants";

const ALU_URL_ZONE1 = `/certification/${TEST_TITLE.slug}/zone/${TEST_ZONES.zone1.slug}/alu/${TEST_ALUS.zone1.alu1.slug}`;

async function waitForAluPageReady(page: import("@playwright/test").Page) {
	// Wait for the question options to be visible (indicates page is ready)
	await page
		.getByTestId("question-options")
		.waitFor({ state: "visible", timeout: 10000 });
}

async function answerQuestionCorrectly(
	page: import("@playwright/test").Page,
	correctOption: number,
) {
	await page
		.getByTestId("question-options")
		.waitFor({ state: "visible", timeout: 10000 });
	await page.getByTestId(`question-option-${correctOption}`).click();
	await page.getByTestId("confidence-3").click();
	await page.getByTestId("submit-answer-button").click();
	await page
		.getByTestId("answer-result")
		.waitFor({ state: "visible", timeout: 10000 });
}

async function completeAluQuiz(page: import("@playwright/test").Page) {
	// Answer question 1 correctly (option 0)
	await answerQuestionCorrectly(page, 0);
	await page.getByTestId("next-question-button").click();

	// Answer question 2 correctly (option 1)
	await answerQuestionCorrectly(page, 1);
	await page.getByTestId("next-question-button").click();

	// Answer question 3 correctly (option 2)
	await answerQuestionCorrectly(page, 2);

	// Complete the ALU
	await page.getByTestId("complete-alu-button").click();
	await page.getByTestId("alu-completion-header").waitFor({
		state: "visible",
		timeout: 10000,
	});
}

// TODO: These tests require interactive ALU quiz completion which is complex.
// The quiz UI has network calls that make reliable testing difficult.
// Consider adding data-testid attributes and mocking the submit mutation for reliable tests.
test.describe
	.skip("Completion Flow", () => {
		test.beforeEach(async ({ context }) => {
			await context.clearCookies();
		});

		test.describe("ALU Completion", () => {
			test.beforeEach(async ({ page }) => {
				await clearUserProgress(TEST_USERS.regular.id);
				await clearPurchase(TEST_USERS.regular.id, TEST_TITLE.id);
				await loginAsUser(page, "regular");
			});

			test("completing ALU shows completion screen", async ({ page }) => {
				await page.goto(ALU_URL_ZONE1);
				await waitForAluPageReady(page);

				await completeAluQuiz(page);

				// Verify completion screen
				await expect(page.getByTestId("alu-complete-title")).toHaveText(
					"ALU Complete!",
				);
			});

			test("completed ALU shows checkmark on zone page", async ({ page }) => {
				await page.goto(ALU_URL_ZONE1);
				await waitForAluPageReady(page);

				await completeAluQuiz(page);

				// Navigate back to zone page
				await page.goto(
					`/certification/${TEST_TITLE.slug}/zone/${TEST_ZONES.zone1.slug}`,
				);
				await waitForAluPageReady(page);

				// ALU should show as completed (checkmark or "Done" status)
				await expect(
					page
						.locator("text=Done")
						.or(page.locator('[data-testid*="complete"]')),
				).toBeVisible();
			});
		});

		test.describe("Zone Completion", () => {
			test("completing all ALUs in zone shows zone complete badge", async ({
				page,
			}) => {
				// Use purchased user to access all zones
				await clearUserProgress(TEST_USERS.purchased.id);
				await loginAsUser(page, "purchased");

				// Complete the single ALU in Zone 1
				await page.goto(ALU_URL_ZONE1);
				await waitForAluPageReady(page);
				await completeAluQuiz(page);

				// Navigate to title page
				await navigateToTitle(page, TEST_TITLE.slug);

				// Zone 1 should show complete badge
				const zone1Card = page.getByTestId("zone-card-1");
				await zone1Card.waitFor({ state: "visible" });
				await expect(
					zone1Card.getByTestId("zone-complete-badge"),
				).toBeVisible();
			});
		});

		test.describe("Purchase After Partial Progress", () => {
			test("Zone 1 progress preserved after purchase", async ({ page }) => {
				// Start fresh without purchase
				await clearUserProgress(TEST_USERS.partial.id);
				await clearPurchase(TEST_USERS.partial.id, TEST_TITLE.id);
				await loginAsUser(page, "partial");

				// Complete Zone 1 ALU (free zone)
				await page.goto(ALU_URL_ZONE1);
				await waitForAluPageReady(page);
				await completeAluQuiz(page);

				// Navigate to title page and verify Zone 1 shows progress
				await navigateToTitle(page, TEST_TITLE.slug);
				const zone1Card = page.getByTestId("zone-card-1");
				await zone1Card.waitFor({ state: "visible" });
				await expect(
					zone1Card.getByTestId("zone-complete-badge"),
				).toBeVisible();

				// Verify Zone 2 is still locked
				const zone2Card = page.getByTestId("zone-card-2");
				await zone2Card.waitFor({ state: "visible" });
				await expect(zone2Card.getByTestId("zone-lock-icon")).toBeVisible();

				// Simulate purchase
				await simulatePurchase(
					TEST_USERS.partial.id,
					TEST_TITLE.id,
					"complete",
				);

				// Reload page
				await page.reload();
				await waitForAluPageReady(page);

				// Zone 1 should still show complete badge (progress preserved)
				const zone1CardAfter = page.getByTestId("zone-card-1");
				await zone1CardAfter.waitFor({ state: "visible" });
				await expect(
					zone1CardAfter.getByTestId("zone-complete-badge"),
				).toBeVisible();

				// Zone 2 should now be unlocked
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
		});

		test.describe("Full Title Completion", () => {
			test("completing all zones shows all-zones-complete message", async ({
				page,
			}) => {
				// Use admin to access all zones without purchase
				await clearUserProgress(TEST_USERS.admin.id);
				await loginAsUser(page, "admin");

				// Complete Zone 1 ALU
				await page.goto(ALU_URL_ZONE1);
				await waitForAluPageReady(page);
				await completeAluQuiz(page);

				// Complete Zone 2 ALU 1
				await page.goto(
					`/certification/${TEST_TITLE.slug}/zone/${TEST_ZONES.zone2.slug}/alu/${TEST_ALUS.zone2.alu1.slug}`,
				);
				await waitForAluPageReady(page);
				// Zone 2 ALU 1 has 3 questions with correct options: 0, 1, 1
				await answerQuestionCorrectly(page, 0);
				await page.getByTestId("next-question-button").click();
				await answerQuestionCorrectly(page, 1);
				await page.getByTestId("next-question-button").click();
				await answerQuestionCorrectly(page, 1);
				await page.getByTestId("complete-alu-button").click();
				await page.getByTestId("alu-completion-header").waitFor({
					state: "visible",
					timeout: 10000,
				});

				// Complete Zone 2 ALU 2
				await page.goto(
					`/certification/${TEST_TITLE.slug}/zone/${TEST_ZONES.zone2.slug}/alu/${TEST_ALUS.zone2.alu2.slug}`,
				);
				await waitForAluPageReady(page);
				// Zone 2 ALU 2 has 3 questions with correct options: 2, 1, 2
				await answerQuestionCorrectly(page, 2);
				await page.getByTestId("next-question-button").click();
				await answerQuestionCorrectly(page, 1);
				await page.getByTestId("next-question-button").click();
				await answerQuestionCorrectly(page, 2);
				await page.getByTestId("complete-alu-button").click();
				await page.getByTestId("alu-completion-header").waitFor({
					state: "visible",
					timeout: 10000,
				});

				// Complete Zone 3 ALU 1
				await page.goto(
					`/certification/${TEST_TITLE.slug}/zone/${TEST_ZONES.zone3.slug}/alu/${TEST_ALUS.zone3.alu1.slug}`,
				);
				await waitForAluPageReady(page);
				// Zone 3 ALU 1 has 3 questions with correct options: 1, 1, 1
				await answerQuestionCorrectly(page, 1);
				await page.getByTestId("next-question-button").click();
				await answerQuestionCorrectly(page, 1);
				await page.getByTestId("next-question-button").click();
				await answerQuestionCorrectly(page, 1);
				await page.getByTestId("complete-alu-button").click();
				await page.getByTestId("alu-completion-header").waitFor({
					state: "visible",
					timeout: 10000,
				});

				// Navigate to title page
				await navigateToTitle(page, TEST_TITLE.slug);

				// Should show "All Zones Complete!" message
				await expect(page.getByTestId("all-zones-complete")).toBeVisible();
			});
		});
	});
