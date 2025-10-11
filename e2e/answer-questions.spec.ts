import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { loginAsGuest } from "./helpers";

const LESSON_URL =
	"/certification/aws-certified-cloud-practitioner/chapter/introduction-to-cloud-computing-and-aws/lesson/understand-cloud-computing-concepts";

async function navigateToLesson(page: Page) {
	await page.goto(LESSON_URL);
	await page.waitForLoadState("networkidle");
}

async function startQuestions(page: Page) {
	const nextButton = page.getByTestId("lesson-next-button");
	await nextButton.waitFor({ state: "visible", timeout: 10000 });
	await nextButton.click();
}

async function answerAllQuestions(page: Page) {
	const nextButton = page.getByTestId("lesson-next-button");
	let questionIndex = 0;
	const maxQuestions = 50; // Safety limit

	while (questionIndex < maxQuestions) {
		// Wait a bit for the card animation
		await page.waitForTimeout(500);

		// Try to find a multiple choice radio button
		const radioButton = page.getByTestId(`question-${questionIndex}-option-0`);
		const hasRadio = await radioButton.isVisible().catch(() => false);

		if (hasRadio) {
			// Multiple choice - click first option
			await radioButton.click();
		} else {
			// Short answer - fill textarea
			const textarea = page.getByTestId(`question-${questionIndex}-answer`);
			const hasTextarea = await textarea.isVisible().catch(() => false);
			if (hasTextarea)
				await textarea.fill("This is a test answer for the question.");
		}

		// Check if we see "Check answers" text (means we're on the last question)
		const checkButton = page.getByTestId("lesson-check-answers");
		const buttonText = await checkButton.textContent();
		const isLastQuestion = buttonText === "Check answers";

		if (isLastQuestion) break;

		// Click next to go to the next question
		await nextButton.click();
		questionIndex++;
	}
}

async function submitAnswers(page: Page) {
	const checkButton = page.getByTestId("lesson-check-answers");
	await expect(checkButton).toBeEnabled();
	await checkButton.click();

	await page.waitForURL(/\/feedback\//, { timeout: 15000 });
	await expect(page).toHaveURL(/\/feedback\//);
}

async function verifyFeedbackDisplayed(page: Page) {
	await expect(page.getByTestId("feedback-question-0-label")).toBeVisible();
	await expect(
		page.getByTestId("feedback-question-0-answered-label"),
	).toBeVisible();
}

async function verifyFeedbackStreaming(page: Page) {
	// Check for feedback streaming on incorrect answers
	// Look for the "Incorrect!" badge which indicates feedback
	const incorrectBadge = page.getByTestId("feedback-question-0-incorrect");
	const hasIncorrectAnswer = await incorrectBadge
		.isVisible()
		.catch(() => false);

	if (hasIncorrectAnswer) {
		// Check if feedback is streaming (spinner should appear then disappear)
		const spinner = page.getByTestId("feedback-question-0-spinner");
		const hasSpinner = await spinner.isVisible().catch(() => false);

		if (hasSpinner) await expect(spinner).toBeHidden({ timeout: 30000 });

		// Verify feedback text is present (should have some content after streaming)
		const feedbackText = page.getByTestId("feedback-question-0-feedback");
		await expect(feedbackText).toBeVisible({ timeout: 5000 });
	}
}

async function verifyNextUpButton(page: Page) {
	await expect(page.getByTestId("feedback-next-up-button")).toBeVisible();
}

test("guest can answer questions and submit", async ({ page, context }) => {
	await context.clearCookies();
	await loginAsGuest(page);

	await navigateToLesson(page);
	await startQuestions(page);
	await answerAllQuestions(page);
	await submitAnswers(page);
	await verifyFeedbackDisplayed(page);
	await verifyFeedbackStreaming(page);
	await verifyNextUpButton(page);
});
