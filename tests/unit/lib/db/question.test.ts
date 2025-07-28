import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDBQuestions } from "../../../../src/lib/db/question";
import {
	createTestAnswer,
	createTestChapter,
	createTestEvaluation,
	createTestLearningObjective,
	createTestQuestion,
	createTestTitle,
	createTestUser,
} from "../../../db/helpers";
import { setupTestDatabase } from "../../../db/setup-test-db";

describe("Database - Question", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("getDBQuestions", () => {
		it("should return questions with all related information for a learning objective", async () => {
			const user = await createTestUser();
			const title = await createTestTitle({ name: "Test Course" });
			const chapter = await createTestChapter(title.id, {
				name: "Test Chapter",
				num: 1,
			});
			const learningObjective = await createTestLearningObjective(chapter.id, {
				name: "Test Learning Objective",
				description: "Test LO description",
			});
			const evaluation = await createTestEvaluation(
				user.id,
				learningObjective.id,
			);
			const question = await createTestQuestion(evaluation.id, {
				text: "What is the answer?",
				type: "multiple_choice",
				options: ["A", "B", "C", "D"],
				correctOption: 0,
			});
			const answer = await createTestAnswer(question.id, user.id, {
				answerText: "This is my answer",
			});

			const result = await getDBQuestions(learningObjective.id);

			expect(result).toHaveLength(1);
			expect(result[0]).toMatchObject({
				loId: learningObjective.id,
				loName: "Test Learning Objective",
				loDescription: "Test LO description",
				evalId: evaluation.id,
				chapterId: chapter.id,
				questionId: question.id,
				questionText: "What is the answer?",
				questionType: "multiple_choice",
				options: ["A", "B", "C", "D"],
				correctOption: 0,
				answerId: answer.id,
				answerText: "This is my answer",
				chapterNum: 1,
				chapterName: "Test Chapter",
				titleId: title.id,
				titleName: "Test Course",
			});
		});

		it("should return learning objective info even when no questions exist", async () => {
			const title = await createTestTitle({ name: "Empty Course" });
			const chapter = await createTestChapter(title.id, {
				name: "Empty Chapter",
				num: 2,
			});
			const learningObjective = await createTestLearningObjective(chapter.id, {
				name: "Empty Learning Objective",
				description: "No questions yet",
			});

			const result = await getDBQuestions(learningObjective.id);

			expect(result).toHaveLength(1);
			expect(result[0]).toMatchObject({
				loId: learningObjective.id,
				loName: "Empty Learning Objective",
				loDescription: "No questions yet",
				evalId: null,
				chapterId: chapter.id,
				questionId: null,
				questionText: null,
				questionType: null,
				options: null,
				correctOption: null,
				answerId: null,
				answerText: null,
				chapterNum: 2,
				chapterName: "Empty Chapter",
				titleId: title.id,
				titleName: "Empty Course",
			});
		});

		it("should return questions without answers when no answers exist", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const learningObjective = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(
				user.id,
				learningObjective.id,
			);
			const question = await createTestQuestion(evaluation.id, {
				text: "Unanswered question?",
				type: "short_answer",
			});

			const result = await getDBQuestions(learningObjective.id);

			expect(result).toHaveLength(1);
			expect(result[0]).toMatchObject({
				loId: learningObjective.id,
				evalId: evaluation.id,
				questionId: question.id,
				questionText: "Unanswered question?",
				questionType: "short_answer",
				options: null,
				correctOption: null,
				answerId: null,
				answerText: null,
				selectedOption: null,
				isCorrect: null,
				feedback: null,
				score: null,
			});
		});

		it("should handle multiple choice questions correctly", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const learningObjective = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(
				user.id,
				learningObjective.id,
			);
			await createTestQuestion(evaluation.id, {
				text: "Which is correct?",
				type: "multiple_choice",
				options: ["Option A", "Option B", "Option C", "Option D"],
				correctOption: 2,
			});

			const result = await getDBQuestions(learningObjective.id);

			expect(result).toHaveLength(1);
			expect(result[0]).toMatchObject({
				questionText: "Which is correct?",
				questionType: "multiple_choice",
				options: ["Option A", "Option B", "Option C", "Option D"],
				correctOption: 2,
			});
		});

		it("should handle short answer questions correctly", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const learningObjective = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(
				user.id,
				learningObjective.id,
			);
			await createTestQuestion(evaluation.id, {
				text: "Explain your understanding.",
				type: "short_answer",
			});

			const result = await getDBQuestions(learningObjective.id);

			expect(result).toHaveLength(1);
			expect(result[0]).toMatchObject({
				questionText: "Explain your understanding.",
				questionType: "short_answer",
				options: null,
				correctOption: null,
			});
		});

		it("should return empty array for non-existent learning objective", async () => {
			const result = await getDBQuestions(999999);
			expect(result).toHaveLength(0);
		});

		it("should order results by question id desc and answer id desc", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const learningObjective = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(
				user.id,
				learningObjective.id,
			);
			const question1 = await createTestQuestion(evaluation.id, {
				text: "First question?",
			});
			const question2 = await createTestQuestion(evaluation.id, {
				text: "Second question?",
			});
			await createTestAnswer(question1.id, user.id, {
				answerText: "Answer 1",
			});
			await createTestAnswer(question2.id, user.id, {
				answerText: "Answer 2",
			});

			const result = await getDBQuestions(learningObjective.id);

			expect(result).toHaveLength(1);
			expect(result[0].questionId).toBe(question2.id);
			expect(result[0].questionText).toBe("Second question?");
		});

		it("should include all required fields in the result", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const learningObjective = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(
				user.id,
				learningObjective.id,
			);
			const question = await createTestQuestion(evaluation.id);
			await createTestAnswer(question.id, user.id);

			const result = await getDBQuestions(learningObjective.id);

			expect(result).toHaveLength(1);
			const record = result[0];

			expect(record).toHaveProperty("loId");
			expect(record).toHaveProperty("loName");
			expect(record).toHaveProperty("loDescription");
			expect(record).toHaveProperty("evalId");
			expect(record).toHaveProperty("chapterId");
			expect(record).toHaveProperty("questionId");
			expect(record).toHaveProperty("questionText");
			expect(record).toHaveProperty("questionType");
			expect(record).toHaveProperty("options");
			expect(record).toHaveProperty("correctOption");
			expect(record).toHaveProperty("answerId");
			expect(record).toHaveProperty("answerText");
			expect(record).toHaveProperty("selectedOption");
			expect(record).toHaveProperty("isCorrect");
			expect(record).toHaveProperty("feedback");
			expect(record).toHaveProperty("score");
			expect(record).toHaveProperty("chapterNum");
			expect(record).toHaveProperty("chapterName");
			expect(record).toHaveProperty("titleId");
			expect(record).toHaveProperty("titleName");

			expect(typeof record.loId).toBe("number");
			expect(typeof record.loName).toBe("string");
			expect(typeof record.loDescription).toBe("string");
			expect(typeof record.evalId).toBe("number");
			expect(typeof record.chapterId).toBe("number");
			expect(typeof record.questionId).toBe("number");
			expect(typeof record.questionText).toBe("string");
			expect(typeof record.questionType).toBe("string");
			expect(typeof record.answerId).toBe("number");
			expect(typeof record.answerText).toBe("string");
			expect(typeof record.chapterNum).toBe("number");
			expect(typeof record.chapterName).toBe("string");
			expect(typeof record.titleId).toBe("number");
			expect(typeof record.titleName).toBe("string");
		});
	});
});
