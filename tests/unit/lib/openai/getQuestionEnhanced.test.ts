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

// Mock the openai module
vi.mock("../../../../src/lib/openai/common", () => ({
	openai: {
		responses: {
			parse: vi.fn(),
		},
	},
}));

describe("Enhanced Question Generation with Two-Step Process", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();

		const { openai } = await import("../../../../src/lib/openai/common");
		const mockOpenAI = vi.mocked(openai.responses.parse);
		let callCount = 0;
		mockOpenAI.mockImplementation(() => {
			callCount++;
			if (callCount === 1) {
				return Promise.resolve({
					output_parsed: {
						lesson:
							"This is a comprehensive lesson about the learning objective covering key concepts and practical applications.",
					},
				}) as any;
			}
			return Promise.resolve({
				output_parsed: {
					multipleChoiceQuestions: [
						{
							text: "Which of the following is correct?",
							options: ["Option A", "Option B", "Option C", "Option D"],
							correctOption: 0,
						},
					],
				},
			}) as any;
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
		const { openai } = await import("../../../../src/lib/openai/common");
		const mockOpenAI = vi.mocked(openai.responses.parse);

		// Verify two calls were made
		expect(mockOpenAI).toHaveBeenCalledTimes(2);

		// Verify first call was for lesson generation
		expect(mockOpenAI).toHaveBeenNthCalledWith(
			1,
			expect.objectContaining({
				model: "gpt-5-mini",
				input: expect.stringContaining("Two Step Test Title"),
				temperature: 0.7,
			}),
		);

		// Verify second call was for questions generation
		expect(mockOpenAI).toHaveBeenNthCalledWith(
			2,
			expect.objectContaining({
				model: "gpt-5-mini",
				input: expect.stringContaining("Two Step Test Title"),
				temperature: 0.7,
			}),
		);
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

		const { openai } = await import("../../../../src/lib/openai/common");
		const mockOpenAI = vi.mocked(openai.responses.parse);
		const secondCallInput = mockOpenAI.mock.calls[1][0].input;

		expect(secondCallInput).toContain(
			"Here are some example practice questions",
		);
		expect(secondCallInput).toContain("What is comprehensive testing?");
		expect(secondCallInput).toContain("What are practical applications?");
		expect(secondCallInput).toContain("Complete testing coverage");
		expect(secondCallInput).toContain("Real-world usage");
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
		const { openai } = await import("../../../../src/lib/openai/common");
		const mockOpenAI = vi.mocked(openai.responses.parse);
		let callCount = 0;
		mockOpenAI.mockImplementation(() => {
			callCount++;
			if (callCount === 1) {
				return Promise.resolve({
					output_parsed: null,
				}) as any;
			}
			return Promise.resolve({
				output_parsed: {
					multipleChoiceQuestions: [],
				},
			}) as any;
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
		).rejects.toThrow("getQuestions: No lesson response from OpenAI");
	});

	it("should handle errors gracefully when questions generation fails", async () => {
		const { openai } = await import("../../../../src/lib/openai/common");
		const mockOpenAI = vi.mocked(openai.responses.parse);
		let callCount = 0;
		mockOpenAI.mockImplementation(() => {
			callCount++;
			if (callCount === 1) {
				return Promise.resolve({
					output_parsed: {
						lesson: "This is a test lesson.",
					},
				}) as any;
			}
			return Promise.resolve({
				output_parsed: null,
			}) as any;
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
		).rejects.toThrow("getQuestions: No questions response from OpenAI");
	});
});
