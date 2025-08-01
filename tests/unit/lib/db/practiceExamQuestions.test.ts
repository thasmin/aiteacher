import { beforeAll, describe, expect, it } from "vitest";
import {
	createPracticeExamQuestion,
	searchSimilarQuestions,
	updateQuestionEmbedding,
} from "../../../../src/lib/db/practiceExamQuestions";
import { createTestTitle } from "../../../db/helpers";
import { setupTestDatabase } from "../../../db/setup-test-db";
import { testDb } from "../../../db/test-db";

describe("Practice Exam Questions", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	it("should create a practice exam question with embedding", async () => {
		// First, we need a title to reference
		const title = await createTestTitle({
			name: "Test Title",
			slug: "test-title",
		});

		const questionData = {
			titleId: title.id,
			questionText: "What is the capital of France?",
			answerA: "London",
			answerB: "Berlin",
			answerC: "Paris",
			answerD: "Madrid",
			answerE: "Rome",
			correctAnswer: [3],
		};

		const question = await createPracticeExamQuestion(questionData);
		expect(question).toBeDefined();
		if (!question) throw new Error("Question creation failed");
		expect(question.id).toBeDefined();
		expect(question.questionText).toBe(questionData.questionText);
		expect(question.titleId).toBe(title.id);
		expect(question.correctAnswer).toEqual([3]);
		expect(question.embedding).toBeDefined();
		// PostgreSQL returns vector as string, not array
		expect(typeof question.embedding).toBe("string");
	});

	it("should search for similar questions", async () => {
		// Create a title for this test
		const title = await createTestTitle({
			name: "Search Test Title",
			slug: "search-test-title",
		});

		// Create a few more questions
		const questions = [
			{
				titleId: title.id,
				questionText: "What is the capital city of Germany?",
				answerA: "Munich",
				answerB: "Berlin",
				answerC: "Hamburg",
				answerD: "Frankfurt",
				answerE: "Cologne",
				correctAnswer: [2],
			},
			{
				titleId: title.id,
				questionText: "Which programming language is used for web development?",
				answerA: "Python",
				answerB: "Java",
				answerC: "JavaScript",
				answerD: "C++",
				answerE: "Ruby",
				correctAnswer: [3],
			},
		];

		for (const questionData of questions) {
			await createPracticeExamQuestion(questionData);
		}

		// Search for questions similar to "capital city"
		const similarQuestions = await searchSimilarQuestions(
			"What is the capital city of Italy?",
			title.id,
			3,
		);

		expect(similarQuestions).toBeDefined();
		expect(Array.isArray(similarQuestions)).toBe(true);
		expect(similarQuestions.length).toBeGreaterThan(0);

		// The results should be ordered by similarity (highest first)
		for (let i = 0; i < similarQuestions.length - 1; i++) {
			expect(similarQuestions[i].similarity).toBeGreaterThanOrEqual(
				similarQuestions[i + 1].similarity,
			);
		}

		// All results should have similarity scores
		for (const question of similarQuestions) {
			expect(question.similarity).toBeDefined();
			expect(typeof question.similarity).toBe("number");
			// Similarity can be negative with random embeddings in test mode
			expect(question.similarity).toBeGreaterThanOrEqual(-1);
			expect(question.similarity).toBeLessThanOrEqual(1);
		}
	});

	it("should update question embedding", async () => {
		// Create a title and question for this test
		const title = await createTestTitle({
			name: "Update Test Title",
			slug: "update-test-title",
		});

		const questionData = {
			titleId: title.id,
			questionText: "Original question text",
			answerA: "A",
			answerB: "B",
			answerC: "C",
			answerD: "D",
			answerE: "E",
			correctAnswer: [1],
		};

		const question = await createPracticeExamQuestion(questionData);
		expect(question).toBeDefined();
		if (!question) throw new Error("Question creation failed");

		const originalEmbedding = question.embedding;
		const newQuestionText = "What is the largest planet in our solar system?";

		await updateQuestionEmbedding(question.id, newQuestionText);

		// Verify the embedding was updated
		const updatedQuestion = await testDb
			.selectFrom("practiceExamQuestions")
			.selectAll()
			.where("id", "=", question.id)
			.executeTakeFirst();

		expect(updatedQuestion).toBeDefined();
		expect(updatedQuestion?.embedding).toBeDefined();
		expect(updatedQuestion?.embedding).not.toEqual(originalEmbedding);
		// PostgreSQL returns vector as string, not array
		expect(typeof updatedQuestion?.embedding).toBe("string");
	});
});
