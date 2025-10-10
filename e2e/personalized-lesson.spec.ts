import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { loginAsGuest } from "./helpers";

const LESSON_URL =
	"/certification/aws-certified-cloud-practitioner/chapter/introduction-to-cloud-computing-and-aws/lesson/understand-cloud-computing-concepts";
const CHAPTER_NAME = "Introduction to Cloud Computing and AWS";

async function navigateToLesson(page: Page) {
	await page.goto(LESSON_URL);
	await page.waitForLoadState("networkidle");
}

async function verifyPersonalizedLessonPromptVisible(page: Page) {
	const personalizedPrompt = page.getByTestId("personalized-lesson-prompt");
	await expect(personalizedPrompt).toBeVisible();
}

async function clickGetPersonalizedLesson(page: Page) {
	const getPersonalizedLink = page.getByTestId("get-personalized-lesson-link");
	await getPersonalizedLink.click();
	await page.waitForURL(/\/assessment/);
	await expect(page).toHaveURL(/\/assessment/);
}

async function submitAssessment(page: Page, answer: string) {
	const answerTextarea = page.getByTestId("assessment-answer");
	await answerTextarea.fill(answer);

	const checkAnswerButton = page.getByTestId("assessment-check-answer");
	await checkAnswerButton.click();

	await page.waitForURL(/\/progress/, { timeout: 15000 });
	await page.waitForLoadState("networkidle");
}

async function openChapterFromProgress(page: Page, chapterName: string) {
	const chapterCard = page.locator(`text="${chapterName}"`).first();
	await chapterCard.waitFor({ state: "visible" });
	await chapterCard.click();
	await page.waitForTimeout(1000);
}

async function clickFirstLessonInChapter(page: Page) {
	const lessonLink = page.locator('a[href*="/lesson/"]').first();
	await lessonLink.waitFor({ state: "visible", timeout: 10000 });
	await lessonLink.click();

	await page.waitForURL(/\/lesson\//, { timeout: 10000 });
	await page.waitForLoadState("networkidle");
}

async function verifyLessonHasContent(page: Page) {
	const lessonContent = page.locator(".prose");
	await expect(lessonContent).toBeVisible({ timeout: 10000 });

	const lessonText = await lessonContent.textContent();
	expect(lessonText).toBeTruthy();
	expect(lessonText?.length).toBeGreaterThan(10);
}

test("guest can get personalized lesson", async ({ page, context }) => {
	await context.clearCookies();
	await loginAsGuest(page);

	await navigateToLesson(page);
	await verifyPersonalizedLessonPromptVisible(page);
	await clickGetPersonalizedLesson(page);

	await submitAssessment(
		page,
		"I don't know much about cloud computing. I've heard of AWS but never used it.",
	);

	await openChapterFromProgress(page, CHAPTER_NAME);
	await clickFirstLessonInChapter(page);
	await verifyLessonHasContent(page);
});
