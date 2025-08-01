import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createPracticeExamQuestion } from "../../../../src/lib/db/practiceExamQuestions";
import generateQuestions from "../../../../src/lib/openai/getQuestion";
import {
	createTestChapter,
	createTestLearningObjective,
	createTestTitle,
	createTestUser,
} from "../../../db/helpers";
import { setupTestDatabase } from "../../../db/setup-test-db";
import { testDb } from "../../../db/test-db";

// Mock the latitude module
vi.mock("../../../../src/lib/openai/common", () => ({
	latitude: {
		prompts: {
			run: vi.fn(),
		},
	},
}));

describe("Enhanced Question Generation with Two-Step Process", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();

		const { latitude } = await import("../../../../src/lib/openai/common");
		const mockLatitudeRun = vi.mocked(latitude.prompts.run);
		mockLatitudeRun.mockImplementation((promptName: string) => {
			if (promptName === "generate-lesson") {
				return Promise.resolve({
					response: {
						streamType: "object",
						object: {
							lesson:
								"This is a comprehensive lesson about the learning objective covering key concepts and practical applications.",
						},
					},
				} as any);
			}
			if (promptName === "generate-questions") {
				return Promise.resolve({
					response: {
						streamType: "object",
						object: {
							shortAnswerQuestion: {
								text: "What is the main concept?",
							},
							multipleChoiceQuestions: [
								{
									text: "Which of the following is correct?",
									options: ["Option A", "Option B", "Option C", "Option D"],
									correctOption: 0,
								},
							],
						},
					},
				} as any);
			}
			return Promise.resolve(undefined);
		});
	});

	it("should make two separate calls to latitude prompts", async () => {
		const title = await createTestTitle({
			name: "Two Step Test Title",
			slug: "two-step-test-title",
		});

		const chapter = await createTestChapter(title.id, {
			name: "Two Step Test Chapter",
			num: 1,
		});

		const learningObjective = await createTestLearningObjective(chapter.id, {
			name: "Two Step Learning Objective",
			description: "Learn about the two-step process",
		});

		const user = await createTestUser();

		// Create a chapter assessment (required)
		await testDb
			.insertInto("chapterAssessments")
			.values({
				chapterId: chapter.id,
				userId: user.id,
				answer: "I understand the basics",
				score: 70,
			})
			.execute();

		// Generate questions
		await generateQuestions(learningObjective.id, user.id);

		// Get the mocked function
		const { latitude } = await import("../../../../src/lib/openai/common");
		const mockLatitudeRun = vi.mocked(latitude.prompts.run);

		// Verify two calls were made
		expect(mockLatitudeRun).toHaveBeenCalledTimes(2);

		// Verify first call was to generate-lesson
		expect(mockLatitudeRun).toHaveBeenNthCalledWith(1, "generate-lesson", {
			parameters: expect.objectContaining({
				titleName: "Two Step Test Title",
				chapterName: "Two Step Test Chapter",
				loName: "Two Step Learning Objective",
				loDescription: "Learn about the two-step process",
				scoreMessage: expect.any(String),
			}),
		});

		// Verify second call was to generate-questions
		expect(mockLatitudeRun).toHaveBeenNthCalledWith(2, "generate-questions", {
			parameters: expect.objectContaining({
				titleName: "Two Step Test Title",
				chapterName: "Two Step Test Chapter",
				loName: "Two Step Learning Objective",
				loDescription: "Learn about the two-step process",
				exampleQuestions: expect.any(String),
			}),
		});
	});

	it("should include practice questions as examples when available", async () => {
		const title = await createTestTitle({
			name: "Example Test Title",
			slug: "example-test-title",
		});
		const chapter = await createTestChapter(title.id, {
			name: "Example Test Chapter",
			num: 1,
		});
		const learningObjective = await createTestLearningObjective(chapter.id, {
			name: "Example Learning Objective",
			description: "Learn about examples and testing",
		});
		const user = await createTestUser();
		await createPracticeExamQuestion({
			titleId: title.id,
			questionText: "What is comprehensive testing?",
			answerA: "Basic testing only",
			answerB: "Complete testing coverage",
			answerC: "No testing needed",
			answerD: "Random testing",
			answerE: "Manual testing only",
			correctAnswer: [2],
		});
		await createPracticeExamQuestion({
			titleId: title.id,
			questionText: "What are practical applications?",
			answerA: "Theoretical concepts",
			answerB: "Real-world usage",
			answerC: "Academic studies",
			answerD: "Research papers",
			answerE: "Abstract ideas",
			correctAnswer: [2],
		});
		await testDb
			.insertInto("chapterAssessments")
			.values({
				chapterId: chapter.id,
				userId: user.id,
				answer: "I want to learn more",
				score: 60,
			})
			.execute();
		await generateQuestions(learningObjective.id, user.id);

		const { latitude } = await import("../../../../src/lib/openai/common");
		const mockLatitudeRun = vi.mocked(latitude.prompts.run);
		const secondCallArgs = mockLatitudeRun.mock.calls[1][1];
		const exampleQuestions = secondCallArgs?.parameters?.exampleQuestions;

		expect(exampleQuestions).toContain(
			"Here are some example practice questions",
		);
		expect(exampleQuestions).toContain("What is comprehensive testing?");
		expect(exampleQuestions).toContain("What are practical applications?");
		expect(exampleQuestions).toContain("Complete testing coverage");
		expect(exampleQuestions).toContain("Real-world usage");
	});

	it("should save lesson from first prompt and questions from second prompt", async () => {
		const title = await createTestTitle({
			name: "Save Test Title",
			slug: "save-test-title",
		});
		const chapter = await createTestChapter(title.id, {
			name: "Save Test Chapter",
			num: 1,
		});
		const learningObjective = await createTestLearningObjective(chapter.id, {
			name: "Save Learning Objective",
			description: "Test saving functionality",
		});
		const user = await createTestUser();
		await testDb
			.insertInto("chapterAssessments")
			.values({
				chapterId: chapter.id,
				userId: user.id,
				answer: "Ready to learn",
				score: 80,
			})
			.execute();
		const questions = await generateQuestions(learningObjective.id, user.id);
		const evaluation = await testDb
			.selectFrom("evaluations")
			.selectAll()
			.where("loId", "=", learningObjective.id)
			.where("userId", "=", user.id)
			.executeTakeFirst();

		expect(evaluation).toBeDefined();
		expect(evaluation?.lesson).toBe(
			"This is a comprehensive lesson about the learning objective covering key concepts and practical applications.",
		);
		expect(questions).toBeDefined();
		expect(questions.length).toBeGreaterThan(0);
		expect(questions[0].text).toBe("Which of the following is correct?");
	});

	it("should handle errors gracefully when lesson generation fails", async () => {
		const { latitude } = await import("../../../../src/lib/openai/common");
		const mockLatitudeRun = vi.mocked(latitude.prompts.run);
		mockLatitudeRun.mockImplementation((promptName: string) => {
			if (promptName === "generate-lesson") {
				return Promise.resolve({
					response: {
						streamType: "text",
						object: null,
					},
				} as any);
			}
			return Promise.resolve(undefined);
		});

		const title = await createTestTitle({
			name: "Fail Test Title",
			slug: "fail-test-title",
		});
		const chapter = await createTestChapter(title.id, {
			name: "Fail Test Chapter",
			num: 1,
		});
		const learningObjective = await createTestLearningObjective(chapter.id, {
			name: "Fail Learning Objective",
			description: "This should fail",
		});
		const user = await createTestUser();
		await testDb
			.insertInto("chapterAssessments")
			.values({
				chapterId: chapter.id,
				userId: user.id,
				answer: "Test answer",
				score: 50,
			})
			.execute();

		await expect(
			generateQuestions(learningObjective.id, user.id),
		).rejects.toThrow("getQuestions: No lesson response from Latitude");
	});

	it("should handle errors gracefully when questions generation fails", async () => {
		const { latitude } = await import("../../../../src/lib/openai/common");
		const mockLatitudeRun = vi.mocked(latitude.prompts.run);
		mockLatitudeRun.mockImplementation((promptName: string) => {
			if (promptName === "generate-lesson") {
				return Promise.resolve({
					response: {
						streamType: "object",
						object: {
							lesson: "This is a test lesson.",
						},
					},
				} as any);
			}
			if (promptName === "generate-questions") {
				return Promise.resolve({
					response: {
						streamType: "text",
						object: null,
					},
				} as any);
			}
			return Promise.resolve(undefined);
		});

		const title = await createTestTitle({
			name: "Questions Fail Test Title",
			slug: "questions-fail-test-title",
		});
		const chapter = await createTestChapter(title.id, {
			name: "Questions Fail Test Chapter",
			num: 1,
		});
		const learningObjective = await createTestLearningObjective(chapter.id, {
			name: "Questions Fail Learning Objective",
			description: "Questions should fail",
		});
		const user = await createTestUser();
		await testDb
			.insertInto("chapterAssessments")
			.values({
				chapterId: chapter.id,
				userId: user.id,
				answer: "Test answer",
				score: 50,
			})
			.execute();

		await expect(
			generateQuestions(learningObjective.id, user.id),
		).rejects.toThrow("getQuestions: No questions response from Latitude");
	});
});
