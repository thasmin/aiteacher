import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getAnswer } from "../../../../src/lib/db/answer";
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

describe("Database - Answer", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("getAnswer", () => {
		it("should return answer with all related information", async () => {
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
			});
			const answer = await createTestAnswer(question.id, user.id, {
				answerText: "This is my answer",
			});

			const result = await getAnswer(answer.id);

			expect(result).toBeDefined();
			expect(result).toMatchObject({
				answerId: answer.id,
				answerText: "This is my answer",
				questionId: question.id,
				questionText: "What is the answer?",
				loId: learningObjective.id,
				loName: "Test Learning Objective",
				loDescription: "Test LO description",
				chapterId: chapter.id,
				chapterName: "Test Chapter",
				chapterNum: 1,
				titleId: title.id,
				titleName: "Test Course",
			});
		});

		it("should return undefined for non-existent answer", async () => {
			const result = await getAnswer(999999);
			expect(result).toBeUndefined();
		});

		it("should handle answers with different question types", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const learningObjective = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(
				user.id,
				learningObjective.id,
			);
			const multipleChoiceQuestion = await createTestQuestion(evaluation.id, {
				text: "Multiple choice question?",
				type: "multiple_choice",
				options: ["A", "B", "C", "D"],
				correctOption: 0,
			});
			const mcAnswer = await createTestAnswer(
				multipleChoiceQuestion.id,
				user.id,
				{ answerText: "0" },
			);

			const result = await getAnswer(mcAnswer.id);

			expect(result).toBeDefined();
			expect(result?.answerText).toBe("0");
			expect(result?.questionText).toBe("Multiple choice question?");
		});

		it("should return correct data structure with all required fields", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const learningObjective = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(
				user.id,
				learningObjective.id,
			);
			const question = await createTestQuestion(evaluation.id);
			const answer = await createTestAnswer(question.id, user.id);

			const result = await getAnswer(answer.id);

			expect(result).toBeDefined();
			expect(result).toHaveProperty("answerId");
			expect(result).toHaveProperty("answerText");
			expect(result).toHaveProperty("questionId");
			expect(result).toHaveProperty("questionText");
			expect(result).toHaveProperty("loId");
			expect(result).toHaveProperty("loName");
			expect(result).toHaveProperty("loDescription");
			expect(result).toHaveProperty("chapterId");
			expect(result).toHaveProperty("chapterName");
			expect(result).toHaveProperty("chapterNum");
			expect(result).toHaveProperty("titleId");
			expect(result).toHaveProperty("titleName");

			expect(typeof result?.answerId).toBe("number");
			expect(typeof result?.answerText).toBe("string");
			expect(typeof result?.questionId).toBe("number");
			expect(typeof result?.questionText).toBe("string");
			expect(typeof result?.loId).toBe("number");
			expect(typeof result?.loName).toBe("string");
			expect(typeof result?.loDescription).toBe("string");
			expect(typeof result?.chapterId).toBe("number");
			expect(typeof result?.chapterName).toBe("string");
			expect(typeof result?.chapterNum).toBe("number");
			expect(typeof result?.titleId).toBe("number");
			expect(typeof result?.titleName).toBe("string");
		});

		it("should handle answers with long text content", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const learningObjective = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(
				user.id,
				learningObjective.id,
			);
			const question = await createTestQuestion(evaluation.id, {
				text: "Explain in detail your understanding of this concept.",
			});
			const longAnswerText =
				"This is a very long answer that explains the concept in great detail. ".repeat(
					10,
				);
			const answer = await createTestAnswer(question.id, user.id, {
				answerText: longAnswerText,
			});

			const result = await getAnswer(answer.id);

			expect(result).toBeDefined();
			expect(result?.answerText).toBe(longAnswerText);
			expect(result?.answerText?.length).toBeGreaterThan(500);
		});
	});
});
