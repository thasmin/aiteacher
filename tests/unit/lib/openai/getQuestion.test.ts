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

describe("Enhanced Question Generation", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
		// Set up default mock behavior
		const { openai } = await import("../../../../src/lib/openai/common");
		const mockOpenAI = vi.mocked(openai.responses.parse);
		let callCount = 0;
		mockOpenAI.mockImplementation(() => {
			callCount++;
			if (callCount === 1) {
				return Promise.resolve({
					output_parsed: {
						lesson: "This is a test lesson about the learning objective.",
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

	it("should include example questions when generating new questions", async () => {
		const title = await createTestTitle({
			name: "Test Title",
			slug: "test-title",
		});
		const chapter = await createTestChapter(title.id, {
			name: "Test Chapter",
			num: 1,
		});
		const learningObjective = await createTestLearningObjective(chapter.id, {
			name: "Test Learning Objective",
			description: "Learn about testing concepts",
		});
		const user = await createTestUser();
		await createPracticeExamQuestion({
			titleId: title.id,
			questionText: "What is unit testing?",
			answerA: "Testing individual components",
			answerB: "Testing the entire system",
			answerC: "Testing user interfaces",
			answerD: "Testing databases",
			answerE: "Testing networks",
			correctAnswer: [1],
		});
		await createPracticeExamQuestion({
			titleId: title.id,
			questionText: "What is integration testing?",
			answerA: "Testing individual components",
			answerB: "Testing component interactions",
			answerC: "Testing user interfaces",
			answerD: "Testing databases",
			answerE: "Testing networks",
			correctAnswer: [2],
		});
		await testDb
			.insertInto("chapterAssessments")
			.values({
				chapterId: chapter.id,
				userId: user.id,
				answer: "I know some basic testing concepts",
				score: 75,
			})
			.execute();
		const mockOpenAI = vi.mocked(
			(await import("../../../../src/lib/openai/common")).openai,
		);
		const questions = await generateQuestions(learningObjective.id, user.id);

		expect(mockOpenAI.responses.parse).toHaveBeenCalledTimes(2);
		expect(mockOpenAI.responses.parse).toHaveBeenNthCalledWith(
			1,
			expect.objectContaining({
				model: "gpt-5-mini",
				input: expect.stringContaining("Test Title"),
				temperature: 0.7,
			}),
		);
		expect(mockOpenAI.responses.parse).toHaveBeenNthCalledWith(
			2,
			expect.objectContaining({
				model: "gpt-5-mini",
				input: expect.stringContaining("Test Title"),
				temperature: 0.7,
			}),
		);

		const calls = vi.mocked(mockOpenAI.responses.parse).mock.calls;
		expect(calls.length).toBe(2);

		// Verify the second call contains example questions
		const secondCallInput = calls[1][0].input;
		if (secondCallInput) {
			expect(secondCallInput).toContain(
				"Here are some example practice questions",
			);
		}
		expect(questions).toBeDefined();
		expect(Array.isArray(questions)).toBe(true);
	});

	it("should work gracefully when no practice questions are found", async () => {
		const title = await createTestTitle({
			name: "Empty Test Title",
			slug: "empty-test-title",
		});
		const chapter = await createTestChapter(title.id, {
			name: "Empty Test Chapter",
			num: 1,
		});
		const learningObjective = await createTestLearningObjective(chapter.id, {
			name: "Empty Learning Objective",
			description: "Learn about something completely different",
		});
		const user = await createTestUser();
		await testDb
			.insertInto("chapterAssessments")
			.values({
				chapterId: chapter.id,
				userId: user.id,
				answer: "I don't know much about this topic",
				score: 25,
			})
			.execute();
		const questions = await generateQuestions(learningObjective.id, user.id);

		const mockOpenAI = vi.mocked(
			(await import("../../../../src/lib/openai/common")).openai,
		);
		expect(mockOpenAI.responses.parse).toHaveBeenCalledTimes(2);
		expect(mockOpenAI.responses.parse).toHaveBeenNthCalledWith(
			1,
			expect.objectContaining({
				model: "gpt-5-mini",
				temperature: 0.7,
			}),
		);
		expect(mockOpenAI.responses.parse).toHaveBeenNthCalledWith(
			2,
			expect.objectContaining({
				model: "gpt-5-mini",
				temperature: 0.7,
			}),
		);

		expect(questions).toBeDefined();
		expect(Array.isArray(questions)).toBe(true);
	});

	it("should handle lesson generation failure gracefully", async () => {
		const mockOpenAI = vi.mocked(
			(await import("../../../../src/lib/openai/common")).openai,
		);
		let callCount = 0;
		vi.mocked(mockOpenAI.responses.parse).mockImplementation(() => {
			callCount++;
			if (callCount === 1) {
				// First call (lesson generation) returns null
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

	it("should handle questions generation failure gracefully", async () => {
		const mockOpenAI = vi.mocked(
			(await import("../../../../src/lib/openai/common")).openai,
		);
		let callCount = 0;
		vi.mocked(mockOpenAI.responses.parse).mockImplementation(() => {
			callCount++;
			if (callCount === 1) {
				// First call (lesson generation) succeeds
				return Promise.resolve({
					output_parsed: {
						lesson: "This is a test lesson.",
					},
				}) as any;
			}
			// Second call (questions generation) returns null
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

	it("should use lesson content for similarity search instead of LO description", async () => {
		const title = await createTestTitle({
			name: "Similarity Test Title",
			slug: "similarity-test-title",
		});
		const chapter = await createTestChapter(title.id, {
			name: "Similarity Test Chapter",
			num: 1,
		});
		const learningObjective = await createTestLearningObjective(chapter.id, {
			name: "Similarity Learning Objective",
			description: "Basic description",
		});
		const user = await createTestUser();
		await createPracticeExamQuestion({
			titleId: title.id,
			questionText: "What is advanced machine learning?",
			answerA: "Basic algorithms",
			answerB: "Complex neural networks",
			answerC: "Simple statistics",
			answerD: "Data cleaning",
			answerE: "Data visualization",
			correctAnswer: [2],
		});
		await testDb
			.insertInto("chapterAssessments")
			.values({
				chapterId: chapter.id,
				userId: user.id,
				answer: "Test answer",
				score: 75,
			})
			.execute();

		const mockOpenAI = vi.mocked(
			(await import("../../../../src/lib/openai/common")).openai,
		);
		let callCount = 0;
		vi.mocked(mockOpenAI.responses.parse).mockImplementation(() => {
			callCount++;
			if (callCount === 1) {
				return Promise.resolve({
					output_parsed: {
						lesson:
							"This lesson covers advanced machine learning concepts including neural networks and deep learning algorithms.",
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
		const questions = await generateQuestions(learningObjective.id, user.id);

		const calls = vi.mocked(mockOpenAI.responses.parse).mock.calls;
		const secondCallInput = calls[1][0].input;
		if (secondCallInput) {
			expect(secondCallInput).toContain("What is advanced machine learning?");
			expect(secondCallInput).toContain("Complex neural networks");
		}
		expect(questions).toBeDefined();
		expect(Array.isArray(questions)).toBe(true);
	});

	it("should save lesson content from first prompt and questions from second prompt", async () => {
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
			description: "Test saving",
		});
		const user = await createTestUser();
		await testDb
			.insertInto("chapterAssessments")
			.values({
				chapterId: chapter.id,
				userId: user.id,
				answer: "Test answer",
				score: 80,
			})
			.execute();

		const mockOpenAI = vi.mocked(
			(await import("../../../../src/lib/openai/common")).openai,
		);
		let callCount = 0;
		vi.mocked(mockOpenAI.responses.parse).mockImplementation(() => {
			callCount++;
			if (callCount === 1) {
				return Promise.resolve({
					output_parsed: {
						lesson: "This is a test lesson about the learning objective.",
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
		const questions = await generateQuestions(learningObjective.id, user.id);

		const evaluation = await testDb
			.selectFrom("evaluations")
			.selectAll()
			.where("loId", "=", learningObjective.id)
			.where("userId", "=", user.id)
			.executeTakeFirst();
		expect(evaluation).toBeDefined();
		expect(evaluation?.lesson).toBe(
			"This is a test lesson about the learning objective.",
		);
		expect(questions).toBeDefined();
		expect(questions.length).toBeGreaterThan(0);
		expect(questions[0].text).toBe("Which of the following is correct?");
	});
});
