import { expect, test } from "@playwright/test";
import { TestHelpers } from "../tests/db/helpers";
import db from "./e2e-db";
import { loginAsUser } from "./helpers";

test("authenticated user sees completed lesson on todo page", async ({
	page,
	context,
}) => {
	await context.clearCookies();

	// Create test helpers for e2e database
	const helpers = new TestHelpers(db);

	// Get the seeded test data
	const title = await db
		.selectFrom("titles")
		.where("slug", "=", "aws-certified-cloud-practitioner")
		.selectAll()
		.executeTakeFirstOrThrow();

	const chapter = await db
		.selectFrom("chapters")
		.where("slug", "=", "introduction-to-cloud-computing-and-aws")
		.where("titleId", "=", title.id)
		.selectAll()
		.executeTakeFirstOrThrow();

	const lo = await db
		.selectFrom("learningObjectives")
		.where("slug", "=", "understand-cloud-computing-concepts")
		.where("chapterId", "=", chapter.id)
		.selectAll()
		.executeTakeFirstOrThrow();

	// Create a second LO in the same chapter so we can test in-progress state
	const lo2 = await helpers.createLearningObjective(chapter.id, {
		name: "Understand AWS global infrastructure",
		slug: "understand-aws-global-infrastructure",
		description: "Learn about AWS regions and availability zones",
		defaultLesson: "AWS has a global infrastructure...",
	});

	// Create and authenticate as a test user (guest converted to real user)
	const { user } = await loginAsUser(page);

	// Create an evaluation with a high score for the FIRST LO (completed)
	const evaluation1 = await helpers.createEvaluation(user.id, lo.id, {
		lesson: "Cloud computing is the on-demand delivery of IT resources.",
		score: 95, // High score to mark as completed (>= 90)
	});

	// Create a question and answer for first evaluation
	const question1 = await helpers.createQuestion(evaluation1.id, {
		text: "What is cloud computing?",
		options: [
			"On-demand IT resources",
			"Physical servers",
			"Local storage",
			"Desktop computers",
		],
		correctOption: 0,
	});

	await helpers.createAnswer(question1.id, user.id, {
		selectedOption: 0,
		isCorrect: true,
		score: 100,
	});

	// Create an evaluation with a LOW score for the SECOND LO (incomplete)
	const evaluation2 = await helpers.createEvaluation(user.id, lo2.id, {
		lesson: "AWS global infrastructure consists of regions...",
		knowledgeGap: "Need to understand availability zones better",
		score: 60, // Low score - not completed
	});

	// Create a question and answer for second evaluation
	const question2 = await helpers.createQuestion(evaluation2.id, {
		text: "What is an AWS region?",
		options: ["A geographical area", "A server", "A database", "An API"],
		correctOption: 0,
	});

	await helpers.createAnswer(question2.id, user.id, {
		selectedOption: 1, // Wrong answer
		isCorrect: false,
		score: 0,
	});

	// Navigate to the todo page
	await page.goto("/todo");
	await page.waitForLoadState("networkidle");

	// Verify the page loaded correctly
	await expect(page).toHaveURL("/todo");
	await expect(page.locator("h2")).toHaveText(title.name);

	// Verify the chapter appears on the page
	const chapterElement = page.locator(`text="${chapter.name}"`).first();
	await expect(chapterElement).toBeVisible();

	// Verify the chapter is marked as "next-up" (in-progress with incomplete work)
	const chapterContainer = page.locator("li").filter({ hasText: chapter.name });
	await expect(chapterContainer).toHaveClass(/border-sky-dark/); // next-up has blue border
	await expect(chapterContainer.locator("text=next up")).toBeVisible();

	// Verify the "Study" button is shown (shown for next-up chapters)
	const studyButton = chapterContainer.locator('a:has-text("Study")').first();
	await expect(studyButton).toBeVisible();

	// Verify learning objectives are visible (only shown for next-up and in-progress)
	const loSection = page.locator("text=Learning Objectives");
	await expect(loSection).toBeVisible();

	// Verify both LOs are listed
	await expect(page.locator(`text="${lo.name}"`)).toBeVisible();
	await expect(page.locator(`text="${lo2.name}"`)).toBeVisible();

	// Verify the knowledge gap is shown for the incomplete LO
	await expect(
		page.locator("text=Need to understand availability zones better"),
	).toBeVisible();
});
