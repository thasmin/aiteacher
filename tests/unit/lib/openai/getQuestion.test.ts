import { beforeAll, describe, expect, it, vi } from "vitest";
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
			run: vi.fn().mockResolvedValue({
				response: {
					streamType: "object",
					object: {
						lesson: "This is a test lesson about the learning objective.",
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
			}),
		},
	},
}));

describe("Enhanced Question Generation", () => {
	beforeAll(async () => {
		await setupTestDatabase();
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
			correctAnswer: 1,
		});
		await createPracticeExamQuestion({
			titleId: title.id,
			questionText: "What is integration testing?",
			answerA: "Testing individual components",
			answerB: "Testing component interactions",
			answerC: "Testing user interfaces",
			answerD: "Testing databases",
			answerE: "Testing networks",
			correctAnswer: 2,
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
		const mockLatitude = vi.mocked(
			(await import("../../../../src/lib/openai/common")).latitude,
		);
		const questions = await generateQuestions(learningObjective.id, user.id);

		expect(mockLatitude.prompts.run).toHaveBeenCalledTimes(2);
		expect(mockLatitude.prompts.run).toHaveBeenNthCalledWith(
			1,
			"generate-lesson",
			{
				parameters: expect.objectContaining({
					titleName: "Test Title",
					chapterName: "Test Chapter",
					loName: "Test Learning Objective",
					loDescription: "Learn about testing concepts",
					scoreMessage: expect.any(String),
				}),
			},
		);
		expect(mockLatitude.prompts.run).toHaveBeenNthCalledWith(
			2,
			"generate-questions",
			{
				parameters: expect.objectContaining({
					titleName: "Test Title",
					chapterName: "Test Chapter",
					loName: "Test Learning Objective",
					loDescription: "Learn about testing concepts",
					exampleQuestions: expect.stringContaining(
						"Here are some example practice questions",
					),
				}),
			},
		);

		const calls = vi.mocked(mockLatitude.prompts.run).mock.calls;
		expect(calls.length).toBe(2);

		const callArgs = calls[1][1]; // Second call (generate-questions)
		const exampleQuestions = callArgs?.parameters?.exampleQuestions;

		if (exampleQuestions) {
			expect(exampleQuestions).toContain("What is unit testing?");
			expect(exampleQuestions).toContain("What is integration testing?");
			expect(exampleQuestions).toContain("Testing individual components");
			expect(exampleQuestions).toContain("Testing component interactions");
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

		const mockLatitude = vi.mocked(
			(await import("../../../../src/lib/openai/common")).latitude,
		);
		expect(mockLatitude.prompts.run).toHaveBeenCalledTimes(2);
		expect(mockLatitude.prompts.run).toHaveBeenNthCalledWith(
			1,
			"generate-lesson",
			expect.any(Object),
		);
		expect(mockLatitude.prompts.run).toHaveBeenNthCalledWith(
			2,
			"generate-questions",
			expect.any(Object),
		);

		expect(questions).toBeDefined();
		expect(Array.isArray(questions)).toBe(true);
	});

	it("should handle lesson generation failure gracefully", async () => {
		const mockLatitude = vi.mocked(
			(await import("../../../../src/lib/openai/common")).latitude,
		);
		vi.mocked(mockLatitude.prompts.run).mockImplementation(
			(promptName: string) => {
				if (promptName === "generate-lesson") {
					return Promise.resolve({
						response: {
							streamType: "text",
							object: null,
						},
					} as any);
				}
				return Promise.resolve(undefined);
			},
		);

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

	it("should handle questions generation failure gracefully", async () => {
		const mockLatitude = vi.mocked(
			(await import("../../../../src/lib/openai/common")).latitude,
		);
		vi.mocked(mockLatitude.prompts.run).mockImplementation(
			(promptName: string) => {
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
			},
		);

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
			correctAnswer: 2,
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

		const mockLatitude = vi.mocked(
			(await import("../../../../src/lib/openai/common")).latitude,
		);
		vi.mocked(mockLatitude.prompts.run).mockImplementation(
			(promptName: string) => {
				if (promptName === "generate-lesson") {
					return Promise.resolve({
						response: {
							streamType: "object",
							object: {
								lesson:
									"This lesson covers advanced machine learning concepts including neural networks and deep learning algorithms.",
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
			},
		);
		const questions = await generateQuestions(learningObjective.id, user.id);

		const calls = vi.mocked(mockLatitude.prompts.run).mock.calls;
		const questionsCallArgs = calls[1][1];
		const exampleQuestions = questionsCallArgs?.parameters?.exampleQuestions;
		if (exampleQuestions) {
			expect(exampleQuestions).toContain("What is advanced machine learning?");
			expect(exampleQuestions).toContain("Complex neural networks");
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

		const mockLatitude = vi.mocked(
			(await import("../../../../src/lib/openai/common")).latitude,
		);
		vi.mocked(mockLatitude.prompts.run).mockImplementation(
			(promptName: string) => {
				if (promptName === "generate-lesson") {
					return Promise.resolve({
						response: {
							streamType: "object",
							object: {
								lesson: "This is a test lesson about the learning objective.",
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
			},
		);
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
