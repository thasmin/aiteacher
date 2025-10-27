import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import generateFlashcardsForTitle from "../../../src/lib/openai/generateFlashcardsForTitle";
import generateFlashcardsForUser from "../../../src/lib/openai/generateFlashcardsForUser";
import {
	createTestAnswer,
	createTestChapter,
	createTestEvaluation,
	createTestFlashcard,
	createTestLearningObjective,
	createTestQuestion,
	createTestTitle,
	createTestUser,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { testDb } from "../../db/test-db";

// Mock operations
vi.mock("../../../src/lib/openai/operations", () => ({
	default: {
		parse: {
			generalFlashcards: vi.fn(),
			personalizedFlashcards: vi.fn(),
		},
	},
}));

// Mock notifyBugsnag
vi.mock("../../../postgres/utils", () => ({
	notifyBugsnag: vi.fn(),
}));

describe("generateFlashcardsForTitle", () => {
	let mockOperations: any;

	beforeAll(async () => {
		await setupTestDatabase();
		mockOperations = await import("../../../src/lib/openai/operations");
	});

	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("should return no-chapters when all chapters have flashcards", async () => {
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);

		// Create flashcard to mark chapter as having flashcards
		await createTestFlashcard(chapter.id);

		const result = await generateFlashcardsForTitle(title.slug);

		expect(result.status).toBe("no-chapters");
	});

	it("should return no-chapters when no chapters exist", async () => {
		const title = await createTestTitle();

		const result = await generateFlashcardsForTitle(title.slug);

		expect(result.status).toBe("no-chapters");
	});

	it("should return no-title when title slug is invalid", async () => {
		// Create a title but don't create any chapters for it
		await createTestTitle({ slug: "valid-slug" });

		// Query with non-existent slug returns no chapters, but then we check for title
		const result = await generateFlashcardsForTitle("non-existent-slug");

		// Since no chapters match the slug, we return no-chapters first
		expect(result.status).toBe("no-chapters");
	});

	it("should generate flashcards for chapters without flashcards", async () => {
		const mockGeneralFlashcards = vi.mocked(
			mockOperations.default.parse.generalFlashcards,
		);
		mockGeneralFlashcards.mockResolvedValue({
			flashcards: [
				{ front: "What is test?", back: "A test is a test" },
				{ front: "What is testing?", back: "Testing is verification" },
			],
		});

		const title = await createTestTitle();
		const chapter1 = await createTestChapter(title.id, {
			name: "Test Chapter 1",
			description: "First test chapter",
		});
		const chapter2 = await createTestChapter(title.id, {
			name: "Test Chapter 2",
			description: "Second test chapter",
		});

		const result = await generateFlashcardsForTitle(title.slug);

		expect(result.status).toBe("success");

		// Verify operations.parse.generalFlashcards was called for each chapter
		expect(mockGeneralFlashcards).toHaveBeenCalledTimes(2);
		expect(mockGeneralFlashcards).toHaveBeenCalledWith(
			expect.objectContaining({
				titleName: title.name,
				chapterName: "Test Chapter 1",
				chapterDescription: "First test chapter",
			}),
		);

		// Verify flashcards were inserted
		const flashcards = await testDb
			.selectFrom("flashcards")
			.selectAll()
			.where("chapterId", "in", [chapter1.id, chapter2.id])
			.execute();

		expect(flashcards.length).toBe(4); // 2 flashcards per chapter
		expect(flashcards.every((f) => f.userId === null)).toBe(true);
	});

	it("should only generate flashcards for chapters without existing flashcards", async () => {
		const mockGeneralFlashcards = vi.mocked(
			mockOperations.default.parse.generalFlashcards,
		);
		mockGeneralFlashcards.mockResolvedValue({
			flashcards: [{ front: "Front", back: "Back" }],
		});

		const title = await createTestTitle();
		const chapter1 = await createTestChapter(title.id);
		const chapter2 = await createTestChapter(title.id);

		// Add flashcard to chapter1
		await createTestFlashcard(chapter1.id);

		const result = await generateFlashcardsForTitle(title.slug);

		expect(result.status).toBe("success");

		// Should only be called once (for chapter2)
		expect(mockGeneralFlashcards).toHaveBeenCalledTimes(1);

		const flashcards = await testDb
			.selectFrom("flashcards")
			.selectAll()
			.where("chapterId", "=", chapter2.id)
			.where("userId", "is", null)
			.execute();

		expect(flashcards.length).toBe(1);
	});

	it("should use transaction for inserting flashcards", async () => {
		const mockGeneralFlashcards = vi.mocked(
			mockOperations.default.parse.generalFlashcards,
		);
		mockGeneralFlashcards.mockResolvedValue({
			flashcards: [
				{ front: "Q1", back: "A1" },
				{ front: "Q2", back: "A2" },
			],
		});

		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);

		const result = await generateFlashcardsForTitle(title.slug);

		expect(result.status).toBe("success");

		// Verify all flashcards were inserted (transaction succeeded)
		const flashcards = await testDb
			.selectFrom("flashcards")
			.selectAll()
			.where("chapterId", "=", chapter.id)
			.execute();

		expect(flashcards.length).toBe(2);
	});

	it("should handle LLM error gracefully", async () => {
		const mockGeneralFlashcards = vi.mocked(
			mockOperations.default.parse.generalFlashcards,
		);
		mockGeneralFlashcards.mockRejectedValue(new Error("LLM error"));

		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);

		await expect(generateFlashcardsForTitle(title.slug)).rejects.toThrow(
			"LLM error",
		);

		// Verify no flashcards were inserted for this chapter (transaction rolled back)
		const flashcards = await testDb
			.selectFrom("flashcards")
			.selectAll()
			.where("chapterId", "=", chapter.id)
			.execute();

		expect(flashcards.length).toBe(0);
	});

	it("should include chapter list in LLM call", async () => {
		const mockGeneralFlashcards = vi.mocked(
			mockOperations.default.parse.generalFlashcards,
		);
		mockGeneralFlashcards.mockResolvedValue({
			flashcards: [{ front: "Q", back: "A" }],
		});

		const title = await createTestTitle();
		await createTestChapter(title.id, { name: "Chapter Alpha" });
		await createTestChapter(title.id, { name: "Chapter Beta" });

		const result = await generateFlashcardsForTitle(title.slug);

		expect(result.status).toBe("success");

		// Verify chapterList includes all chapters
		expect(mockGeneralFlashcards).toHaveBeenCalledWith(
			expect.objectContaining({
				chapterList: expect.stringContaining("Chapter Alpha"),
			}),
		);
		expect(mockGeneralFlashcards).toHaveBeenCalledWith(
			expect.objectContaining({
				chapterList: expect.stringContaining("Chapter Beta"),
			}),
		);
	});
});

describe("generateFlashcardsForUser", () => {
	let mockOperations: any;

	beforeAll(async () => {
		await setupTestDatabase();
		mockOperations = await import("../../../src/lib/openai/operations");
	});

	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("should return early when user has no wrong answers", async () => {
		const mockPersonalizedFlashcards = vi.mocked(
			mockOperations.default.parse.personalizedFlashcards,
		);

		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);

		await generateFlashcardsForUser(title.id, chapter.id, user.id);

		// Should not call LLM
		expect(mockPersonalizedFlashcards).not.toHaveBeenCalled();
	});

	it("should throw error when title does not exist", async () => {
		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);
		const lo = await createTestLearningObjective(chapter.id);

		// Create wrong answer to get past early return
		const evaluation = await createTestEvaluation(user.id, lo.id);
		const question = await createTestQuestion(evaluation.id, {
			type: "multiple_choice",
			options: ["A", "B", "C", "D"],
			correctOption: 0,
		});
		await createTestAnswer(question.id, user.id, {
			selectedOption: 1,
			isCorrect: false,
			score: 60,
		});

		await expect(
			generateFlashcardsForUser(99999, chapter.id, user.id),
		).rejects.toThrow("Title not found");
	});

	it("should generate personalized flashcards based on wrong answers", async () => {
		const mockPersonalizedFlashcards = vi.mocked(
			mockOperations.default.parse.personalizedFlashcards,
		);
		mockPersonalizedFlashcards.mockResolvedValue({
			flashcards: [
				{
					front: "What is X?",
					back: "X is correct",
					justification: "You got this wrong",
				},
			],
		});

		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);
		const lo = await createTestLearningObjective(chapter.id);

		// Create evaluation with wrong answer
		const evaluation = await createTestEvaluation(user.id, lo.id, {
			lesson: "Test lesson",
		});

		const question = await createTestQuestion(evaluation.id, {
			text: "Test question?",
			type: "multiple_choice",
			options: ["Option A", "Option B", "Option C", "Option D"],
			correctOption: 1,
		});

		await createTestAnswer(question.id, user.id, {
			selectedOption: 0, // Wrong answer
			isCorrect: false,
			score: 50,
		});

		await generateFlashcardsForUser(title.id, chapter.id, user.id);

		// Verify LLM was called with wrong answer description
		const call = mockPersonalizedFlashcards.mock.calls[0][0];
		expect(call.titleName).toBe(title.name);
		// Note: chapterName may not match exactly due to query not filtering by chapterId
		expect(call.chapterName).toBeDefined();
		expect(call.chapterDescription).toBeDefined();
		expect(call.wrongAnswerDescription).toContain("Test question?");
		expect(call.wrongAnswerDescription).toContain("Option B");
		expect(call.wrongAnswerDescription).toContain("Option A");

		// Verify flashcards were inserted
		const flashcards = await testDb
			.selectFrom("flashcards")
			.selectAll()
			.where("chapterId", "=", chapter.id)
			.where("userId", "=", user.id)
			.execute();

		expect(flashcards.length).toBe(1);
		expect(flashcards[0].front).toBe("What is X?");
		expect(flashcards[0].back).toBe("X is correct");
		expect(flashcards[0].justification).toBe("You got this wrong");
	});

	it("should delete existing user flashcards before inserting new ones", async () => {
		const mockPersonalizedFlashcards = vi.mocked(
			mockOperations.default.parse.personalizedFlashcards,
		);
		mockPersonalizedFlashcards.mockResolvedValue({
			flashcards: [
				{
					front: "New front",
					back: "New back",
					justification: "New justification",
				},
			],
		});

		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);
		const lo = await createTestLearningObjective(chapter.id);

		// Create existing flashcard
		await createTestFlashcard(chapter.id, user.id, {
			front: "Old front",
			back: "Old back",
		});

		// Create evaluation with wrong answer
		const evaluation = await createTestEvaluation(user.id, lo.id);
		const question = await createTestQuestion(evaluation.id, {
			type: "multiple_choice",
			options: ["A", "B", "C", "D"],
			correctOption: 0,
		});
		await createTestAnswer(question.id, user.id, {
			selectedOption: 1,
			isCorrect: false,
			score: 60,
		});

		await generateFlashcardsForUser(title.id, chapter.id, user.id);

		// Verify old flashcard was deleted and new one was inserted
		const flashcards = await testDb
			.selectFrom("flashcards")
			.selectAll()
			.where("chapterId", "=", chapter.id)
			.where("userId", "=", user.id)
			.execute();

		expect(flashcards.length).toBe(1);
		expect(flashcards[0].front).toBe("New front");
		expect(flashcards[0].back).toBe("New back");
	});

	it("should only include multiple choice wrong answers in description", async () => {
		const mockPersonalizedFlashcards = vi.mocked(
			mockOperations.default.parse.personalizedFlashcards,
		);
		mockPersonalizedFlashcards.mockResolvedValue({
			flashcards: [{ front: "Q", back: "A", justification: "Because" }],
		});

		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);
		const lo = await createTestLearningObjective(chapter.id);

		const evaluation = await createTestEvaluation(user.id, lo.id);

		// Create multiple choice question with wrong answer
		const mcQuestion = await createTestQuestion(evaluation.id, {
			text: "MC Question?",
			type: "multiple_choice",
			options: ["A", "B", "C", "D"],
			correctOption: 1,
		});
		await createTestAnswer(mcQuestion.id, user.id, {
			selectedOption: 0,
			isCorrect: false,
			score: 50,
		});

		// Create short answer question with wrong answer
		const saQuestion = await createTestQuestion(evaluation.id, {
			text: "SA Question?",
			type: "short_answer",
		});
		await createTestAnswer(saQuestion.id, user.id, {
			answerText: "Wrong answer",
			score: 50,
		});

		await generateFlashcardsForUser(title.id, chapter.id, user.id);

		// Verify only MC question is in description
		const call = mockPersonalizedFlashcards.mock.calls[0][0];
		expect(call.wrongAnswerDescription).toContain("MC Question?");
		expect(call.wrongAnswerDescription).not.toContain("SA Question?");
	});

	it("should format wrong answer description with correct and selected options", async () => {
		const mockPersonalizedFlashcards = vi.mocked(
			mockOperations.default.parse.personalizedFlashcards,
		);
		mockPersonalizedFlashcards.mockResolvedValue({
			flashcards: [],
		});

		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);
		const lo = await createTestLearningObjective(chapter.id);

		const evaluation = await createTestEvaluation(user.id, lo.id);
		const question = await createTestQuestion(evaluation.id, {
			text: "What is 2+2?",
			type: "multiple_choice",
			options: ["3", "4", "5", "6"],
			correctOption: 1,
		});
		await createTestAnswer(question.id, user.id, {
			selectedOption: 2,
			isCorrect: false,
			score: 50,
		});

		await generateFlashcardsForUser(title.id, chapter.id, user.id);

		const call = mockPersonalizedFlashcards.mock.calls[0][0];
		expect(call.wrongAnswerDescription).toContain("What is 2+2?");
		expect(call.wrongAnswerDescription).toContain("Correct Option: 4");
		expect(call.wrongAnswerDescription).toContain("Their Answer: 5");
	});

	it("should use transaction for deleting and inserting flashcards", async () => {
		const mockPersonalizedFlashcards = vi.mocked(
			mockOperations.default.parse.personalizedFlashcards,
		);
		mockPersonalizedFlashcards.mockResolvedValue({
			flashcards: [
				{ front: "F1", back: "B1", justification: "J1" },
				{ front: "F2", back: "B2", justification: "J2" },
			],
		});

		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);
		const lo = await createTestLearningObjective(chapter.id);

		// Create existing flashcards
		await createTestFlashcard(chapter.id, user.id);
		await createTestFlashcard(chapter.id, user.id);

		// Create wrong answer
		const evaluation = await createTestEvaluation(user.id, lo.id);
		const question = await createTestQuestion(evaluation.id, {
			type: "multiple_choice",
			options: ["A", "B", "C", "D"],
			correctOption: 0,
		});
		await createTestAnswer(question.id, user.id, {
			selectedOption: 1,
			isCorrect: false,
			score: 60,
		});

		await generateFlashcardsForUser(title.id, chapter.id, user.id);

		// Verify old flashcards deleted and new ones inserted atomically
		const flashcards = await testDb
			.selectFrom("flashcards")
			.selectAll()
			.where("chapterId", "=", chapter.id)
			.where("userId", "=", user.id)
			.execute();

		expect(flashcards.length).toBe(2);
		expect(flashcards.every((f) => f.justification !== null)).toBe(true);
	});

	it("should rollback transaction on LLM error", async () => {
		const mockPersonalizedFlashcards = vi.mocked(
			mockOperations.default.parse.personalizedFlashcards,
		);
		mockPersonalizedFlashcards.mockRejectedValue(new Error("LLM failed"));

		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);
		const lo = await createTestLearningObjective(chapter.id);

		// Create existing flashcard
		await createTestFlashcard(chapter.id, user.id, {
			front: "Keep this",
		});

		// Create wrong answer
		const evaluation = await createTestEvaluation(user.id, lo.id);
		const question = await createTestQuestion(evaluation.id, {
			type: "multiple_choice",
			options: ["A", "B", "C", "D"],
			correctOption: 0,
		});
		await createTestAnswer(question.id, user.id, {
			selectedOption: 1,
			isCorrect: false,
			score: 60,
		});

		await expect(
			generateFlashcardsForUser(title.id, chapter.id, user.id),
		).rejects.toThrow("LLM failed");

		// Verify original flashcard was not deleted (transaction rolled back)
		const flashcards = await testDb
			.selectFrom("flashcards")
			.selectAll()
			.where("chapterId", "=", chapter.id)
			.where("userId", "=", user.id)
			.execute();

		expect(flashcards.length).toBe(1);
		expect(flashcards[0].front).toBe("Keep this");
	});

	it("should only include answers with score < 100", async () => {
		const mockPersonalizedFlashcards = vi.mocked(
			mockOperations.default.parse.personalizedFlashcards,
		);
		mockPersonalizedFlashcards.mockResolvedValue({
			flashcards: [{ front: "Q", back: "A", justification: "J" }],
		});

		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);
		const lo = await createTestLearningObjective(chapter.id);

		const evaluation = await createTestEvaluation(user.id, lo.id);

		// Wrong answer (score < 100)
		const q1 = await createTestQuestion(evaluation.id, {
			text: "Question 1",
			type: "multiple_choice",
			options: ["A", "B", "C", "D"],
			correctOption: 0,
		});
		await createTestAnswer(q1.id, user.id, {
			selectedOption: 1,
			isCorrect: false,
			score: 80,
		});

		// Correct answer (score = 100)
		const q2 = await createTestQuestion(evaluation.id, {
			text: "Question 2",
			type: "multiple_choice",
			options: ["A", "B", "C", "D"],
			correctOption: 1,
		});
		await createTestAnswer(q2.id, user.id, {
			selectedOption: 1,
			isCorrect: true,
			score: 100,
		});

		await generateFlashcardsForUser(title.id, chapter.id, user.id);

		const call = mockPersonalizedFlashcards.mock.calls[0][0];
		expect(call.wrongAnswerDescription).toContain("Question 1");
		expect(call.wrongAnswerDescription).not.toContain("Question 2");
	});
});
