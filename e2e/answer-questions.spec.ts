import { expect, test } from "@playwright/test";
import { loginAsGuest } from "./helpers";

test("guest can answer questions and submit", async ({ page, context }) => {
	await context.clearCookies();
	await loginAsGuest(page);

	// Navigate directly to the specific lesson
	await page.goto(
		"/certification/aws-certified-cloud-practitioner/chapter/introduction-to-cloud-computing-and-aws/lesson/understand-cloud-computing-concepts",
	);

	// Wait for the lesson to load
	await page.waitForLoadState("networkidle");

	// Wait for the navigation controls to appear - look for "1 of X" text
	const cardCounter = page.locator("text=/\\d+ of \\d+/");
	await cardCounter.waitFor({ state: "visible", timeout: 10000 });

	// The navigation is in a flex container with the counter and arrow buttons
	// Find all buttons in the navigation area and click the last one (next arrow)
	const navButtons = page.locator("div.flex.items-center.gap-0\\.5 button");
	const nextButton = navButtons.last();
	await nextButton.click();

	// Answer each question
	// We'll need to navigate through all questions and answer them
	let questionIndex = 0;
	const maxQuestions = 50; // Safety limit

	while (questionIndex < maxQuestions) {
		// Wait a bit for the card animation
		await page.waitForTimeout(500);

		// Check if we see "Check answers" button (means we're on the last question)
		const checkButton = page.locator('button:has-text("Check answers")');
		const isLastQuestion = await checkButton.isVisible();

		// Try to find a multiple choice radio button
		const radioButton = page.locator('input[type="radio"]').first();
		const hasRadio = await radioButton.isVisible().catch(() => false);

		if (hasRadio) {
			// Multiple choice - click first option
			await radioButton.click();
		} else {
			// Short answer - fill textarea
			const textarea = page.locator('textarea[name="answer"]');
			const hasTextarea = await textarea.isVisible().catch(() => false);
			if (hasTextarea)
				await textarea.fill("This is a test answer for the question.");
		}

		if (isLastQuestion) break;

		// Click next to go to the next question
		await nextButton.click();
		questionIndex++;
	}

	// Now click "Check answers" to submit
	const checkButton = page.locator('button:has-text("Check answers")');
	await expect(checkButton).toBeEnabled();
	await checkButton.click();

	// Wait for navigation to feedback page
	await page.waitForURL(/\/feedback\//, { timeout: 15000 });

	// Verify we're on the feedback page
	await expect(page).toHaveURL(/\/feedback\//);

	// Verify feedback is displayed
	await expect(page.locator("text=/QUESTION/i").first()).toBeVisible();
	await expect(page.locator("text=/You answered/i").first()).toBeVisible();

	// Check for feedback streaming on incorrect answers
	// Look for the "Incorrect!" badge or "Because" section which indicates feedback
	const incorrectBadge = page.locator("text=/Incorrect!/i").first();
	const hasIncorrectAnswer = await incorrectBadge
		.isVisible()
		.catch(() => false);

	if (hasIncorrectAnswer) {
		// Verify the "Because" section exists for incorrect answers
		await expect(page.locator("text=/Because/i").first()).toBeVisible();

		// Check if feedback is streaming (spinner should appear then disappear)
		const spinner = page.locator("div.animate-spin").first();
		const hasSpinner = await spinner.isVisible().catch(() => false);

		if (hasSpinner) await expect(spinner).toBeHidden({ timeout: 30000 });

		// Verify feedback text is present (should have some content after streaming)
		const feedbackText = page
			.locator("div.text-xl.p-4.rounded-3xl.bg-\\[\\#FAFAFA\\]")
			.filter({ hasText: /.{10,}/ })
			.first();
		await expect(feedbackText).toBeVisible({ timeout: 5000 });
	}

	// Verify "Next Up" button is present
	await expect(page.locator('a:has-text("Next Up")')).toBeVisible();
});
