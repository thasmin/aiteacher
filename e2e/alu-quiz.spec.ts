import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { loginAsGuest } from "./helpers";

const ALU_URL =
	"/certification/aws-certified-cloud-practitioner/zone/cloud-fundamentals/alu/what-is-cloud-computing";

async function navigateToAlu(page: Page) {
	await page.goto(ALU_URL);
	await page.waitForLoadState("networkidle");
}

async function waitForQuestionToLoad(page: Page) {
	// Wait for question options to be visible
	await page
		.getByTestId("question-options")
		.waitFor({ state: "visible", timeout: 10000 });
}

async function selectOption(page: Page, optionIndex: number) {
	const option = page.getByTestId(`question-option-${optionIndex}`);
	await option.waitFor({ state: "visible" });
	await option.click();
}

async function selectConfidence(page: Page, level: number) {
	const confidenceButton = page.getByTestId(`confidence-${level}`);
	await confidenceButton.waitFor({ state: "visible" });
	await confidenceButton.click();
}

async function submitAnswer(page: Page) {
	const submitButton = page.getByTestId("submit-answer-button");
	await submitButton.waitFor({ state: "visible" });
	await expect(submitButton).toBeEnabled();
	await submitButton.click();
}

async function waitForAnswerResult(page: Page) {
	const result = page.getByTestId("answer-result");
	await result.waitFor({ state: "visible", timeout: 10000 });
}

async function goToNextQuestion(page: Page) {
	const nextButton = page.getByTestId("next-question-button");
	await nextButton.waitFor({ state: "visible" });
	await nextButton.click();
}

async function completeAlu(page: Page) {
	const completeButton = page.getByTestId("complete-alu-button");
	await completeButton.waitFor({ state: "visible" });
	await completeButton.click();
}

async function answerQuestion(
	page: Page,
	optionIndex: number,
	confidenceLevel: number,
) {
	await waitForQuestionToLoad(page);
	await selectOption(page, optionIndex);
	await selectConfidence(page, confidenceLevel);
	await submitAnswer(page);
	await waitForAnswerResult(page);
}

test.describe("ALU Quiz Happy Path", () => {
	test("guest can complete ALU quiz with all questions", async ({
		page,
		context,
	}) => {
		await context.clearCookies();
		await loginAsGuest(page);

		// Navigate to ALU page
		await navigateToAlu(page);

		// Verify scenario is displayed
		await expect(
			page.locator("text=Introduction to Cloud Computing"),
		).toBeVisible();

		// Question 1: Answer correctly with high confidence
		await answerQuestion(page, 0, 5); // First option is correct
		await expect(page.getByTestId("result-correct")).toBeVisible();
		await goToNextQuestion(page);

		// Question 2: Answer correctly with medium confidence
		await answerQuestion(page, 1, 3); // Second option is correct
		await expect(page.getByTestId("result-correct")).toBeVisible();
		await goToNextQuestion(page);

		// Question 3: Answer correctly with low confidence
		await answerQuestion(page, 2, 2); // Third option is correct
		await expect(page.getByTestId("result-correct")).toBeVisible();

		// Complete the ALU
		await completeAlu(page);

		// Verify completion screen
		await expect(page.getByTestId("alu-completion-header")).toBeVisible({
			timeout: 10000,
		});
		await expect(page.getByTestId("alu-complete-title")).toHaveText(
			"ALU Complete!",
		);
	});

	test("guest can answer questions incorrectly and see feedback", async ({
		page,
		context,
	}) => {
		await context.clearCookies();
		await loginAsGuest(page);

		await navigateToAlu(page);

		// Answer first question incorrectly
		await waitForQuestionToLoad(page);
		await selectOption(page, 1); // Wrong answer (correct is 0)
		await selectConfidence(page, 4);
		await submitAnswer(page);
		await waitForAnswerResult(page);

		// Verify incorrect result
		await expect(page.getByTestId("result-incorrect")).toBeVisible();

		// Wait for feedback to load (it streams from LLM)
		// Either we see the loading state or the feedback text
		const feedbackLoading = page.getByTestId("feedback-loading");
		const feedbackText = page.getByTestId("feedback-text");

		// Wait for either loading to appear and disappear, or feedback to appear
		const hasLoading = await feedbackLoading.isVisible().catch(() => false);
		if (hasLoading) {
			await expect(feedbackLoading).toBeHidden({ timeout: 10000 });
		}

		// Feedback should eventually be visible for incorrect answers
		await expect(feedbackText).toBeVisible({ timeout: 10000 });
	});

	test("guest can navigate between questions", async ({ page, context }) => {
		await context.clearCookies();
		await loginAsGuest(page);

		await navigateToAlu(page);

		// Answer first question
		await answerQuestion(page, 0, 3);
		await goToNextQuestion(page);

		// Answer second question
		await answerQuestion(page, 1, 3);

		// Go back to first question
		const prevButton = page.getByTestId("previous-question-button");
		await prevButton.waitFor({ state: "visible" });
		await prevButton.click();

		// Verify we're on the first question (should show our previous answer)
		await expect(page.locator("text=Question 1 of")).toBeVisible();
	});

	test("guest can use hint before answering", async ({ page, context }) => {
		await context.clearCookies();
		await loginAsGuest(page);

		await navigateToAlu(page);
		await waitForQuestionToLoad(page);

		// Click hint button
		const hintButton = page.locator("text=Need a hint?");
		await hintButton.waitFor({ state: "visible" });
		await hintButton.click();

		// Verify hint is displayed
		await expect(page.locator("text=Hint")).toBeVisible();
		await expect(
			page.locator("text=Think about how traditional IT"),
		).toBeVisible();
	});

	test("guest can expand learning objectives", async ({ page, context }) => {
		await context.clearCookies();
		await loginAsGuest(page);

		await navigateToAlu(page);

		// Click to expand learning objectives
		const loButton = page.locator("text=Learning Objectives").first();
		await loButton.waitFor({ state: "visible" });
		await loButton.click();

		// Verify LOs are displayed
		await expect(
			page.locator("text=Understand cloud computing fundamentals"),
		).toBeVisible();
		await expect(
			page.locator("text=Identify cloud service models"),
		).toBeVisible();
	});

	test("progress bar updates as questions are answered", async ({
		page,
		context,
	}) => {
		await context.clearCookies();
		await loginAsGuest(page);

		await navigateToAlu(page);

		// Initial progress should be 0/3
		await expect(page.locator("text=0 / 3 answered")).toBeVisible();

		// Answer first question
		await answerQuestion(page, 0, 3);

		// Progress should be 1/3
		await expect(page.locator("text=1 / 3 answered")).toBeVisible();

		await goToNextQuestion(page);
		await answerQuestion(page, 1, 3);

		// Progress should be 2/3
		await expect(page.locator("text=2 / 3 answered")).toBeVisible();
	});
});

test.describe("ALU Quiz - Session Persistence", () => {
	test("answers persist when navigating away and back", async ({
		page,
		context,
	}) => {
		await context.clearCookies();
		await loginAsGuest(page);

		await navigateToAlu(page);

		// Answer first question
		await answerQuestion(page, 0, 5);
		await goToNextQuestion(page);

		// Answer second question
		await answerQuestion(page, 1, 4);

		// Navigate away to zone page
		await page.goto(
			"/certification/aws-certified-cloud-practitioner/zone/cloud-fundamentals",
		);
		await page.waitForLoadState("networkidle");

		// Navigate back to ALU
		await navigateToAlu(page);

		// Verify we're on question 3 (since we answered 1 and 2)
		await expect(page.locator("text=Question 3 of 3")).toBeVisible();

		// Verify progress shows 2 answered
		await expect(page.locator("text=2 / 3 answered")).toBeVisible();
	});
});
