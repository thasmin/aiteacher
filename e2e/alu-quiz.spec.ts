import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { clearAluProgressForAll, loginAsGuest } from "./helpers";

const ALU_URL =
	"/certification/aws-certified-cloud-practitioner/zone/cloud-fundamentals/alu/what-is-cloud-computing";
const ALU_SLUG = "what-is-cloud-computing";

async function navigateToAlu(page: Page) {
	await page.goto(ALU_URL);
	// Wait for the ALU page to be ready by checking for question options
	// Don't use networkidle as ALU pages have continuous network activity
	await page
		.getByTestId("question-options")
		.waitFor({ state: "visible", timeout: 15000 });
	// Wait for React hydration to complete
	await page.waitForTimeout(500);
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
	// Ensure option is enabled (not already answered)
	await expect(option).toBeEnabled({ timeout: 5000 });
	// Click and wait for confidence selector simultaneously
	await Promise.all([
		option.click(),
		page
			.getByTestId("confidence-1")
			.waitFor({ state: "visible", timeout: 10000 }),
	]);
}

async function selectConfidence(page: Page, level: number) {
	const confidenceButton = page.getByTestId(`confidence-${level}`);
	await confidenceButton.waitFor({ state: "visible" });
	await confidenceButton.click();
	// Wait for submit button to become enabled after selecting confidence
	await page
		.getByTestId("submit-answer-button")
		.waitFor({ state: "visible", timeout: 5000 });
}

async function submitAnswer(page: Page) {
	const submitButton = page.getByTestId("submit-answer-button");
	await submitButton.waitFor({ state: "visible" });
	await expect(submitButton).toBeEnabled({ timeout: 5000 });
	// Use Promise.all to click and wait for either result or network response
	// Longer timeout (30s) to handle slow responses when DB connection pool is under pressure
	await Promise.all([
		submitButton.click(),
		// Wait for answer-result to appear (mutation completed)
		page
			.getByTestId("answer-result")
			.waitFor({ state: "visible", timeout: 30000 }),
	]);
}

async function goToNextQuestion(page: Page) {
	const nextButton = page.getByTestId("next-question-button");
	await nextButton.waitFor({ state: "visible" });
	await nextButton.click();
	// Wait for next question to load
	await page
		.getByTestId("question-options")
		.waitFor({ state: "visible", timeout: 10000 });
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
	// submitAnswer now includes waiting for the result
	await submitAnswer(page);
}

test.describe("ALU Quiz Happy Path", () => {
	// Clear ALU progress before each test to ensure fresh state
	test.beforeEach(async () => {
		await clearAluProgressForAll(ALU_SLUG);
	});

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
		// submitAnswer already waits for the result

		// Verify incorrect result
		await expect(page.getByTestId("result-incorrect")).toBeVisible();

		// Verify feedback generation is initiated (shows loading or actual feedback)
		// Note: Full feedback completion may be unreliable in E2E due to pg-boss connection limits
		await expect(
			page.getByTestId("feedback-loading").or(page.getByTestId("feedback-text")),
		).toBeVisible({ timeout: 10000 });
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
		const hintButton = page.getByRole("button", { name: /Need a hint/i });
		await hintButton.waitFor({ state: "visible" });
		await hintButton.click();

		// Verify hint is displayed (matches seeded data)
		await expect(
			page.getByText(/Think about how traditional IT infrastructure/i),
		).toBeVisible({ timeout: 5000 });
	});

	test("guest can expand learning objectives", async ({ page, context }) => {
		await context.clearCookies();
		await loginAsGuest(page);

		await navigateToAlu(page);

		// Click to expand learning objectives
		const loButton = page.getByRole("button", { name: /Learning Objectives/i });
		await loButton.waitFor({ state: "visible" });
		await loButton.scrollIntoViewIfNeeded();
		await loButton.click();
		// Wait for accordion to expand
		await page.getByText(/Click to collapse/i).waitFor({ state: "visible", timeout: 10000 });

		// Verify LOs are displayed (matches seeded data)
		await expect(
			page.getByText(/Understand cloud computing fundamentals/i),
		).toBeVisible({ timeout: 10000 });
		await expect(
			page.getByText(/Identify cloud service models/i),
		).toBeVisible({ timeout: 10000 });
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
	// Clear ALU progress before each test to ensure fresh state
	test.beforeEach(async () => {
		await clearAluProgressForAll(ALU_SLUG);
	});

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
		// Wait for zone page to load by checking for ALU list
		await page
			.locator("h1")
			.first()
			.waitFor({ state: "visible", timeout: 10000 });

		// Navigate back to ALU
		await navigateToAlu(page);

		// Verify we're on question 3 (since we answered 1 and 2)
		await expect(page.locator("text=Question 3 of 3")).toBeVisible();

		// Verify progress shows 2 answered
		await expect(page.locator("text=2 / 3 answered")).toBeVisible();
	});
});
