/**
 * Tests for Quiz Composition
 *
 * Note: These tests require the ALU database tables to exist.
 * Run migrations before running these tests.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createTestAlu,
	createTestAluLO,
	createTestAluQuestion,
	createTestAluSession,
	createTestKnowledgeGapScore,
	createTestQuestionLoWeight,
	createTestTitle,
	createTestUser,
	createTestZone,
} from "../../../tests/db/helpers";
import { setupTestDatabase } from "../../../tests/db/setup-test-db";
import { testDb } from "../../../tests/db/test-db";
import {
	composeQuiz,
	getAluQuestions,
	getGapRecoveryQuestions,
	getKGSStats,
	getSpacedRepetitionQuestions,
	hasCompletedAlu,
} from "./composeQuiz";

// Mock the db module to use testDb
vi.mock("../db/db", async () => {
	const { testDb } = await import("../../../tests/db/test-db");
	return { default: testDb };
});

// Check if ALU tables exist before running tests
async function checkAluTablesExist(): Promise<boolean> {
	try {
		await testDb.selectFrom("alus").select("id").limit(1).execute();
		return true;
	} catch {
		return false;
	}
}

// Check at module load if ALU tables exist
const aluTablesExistPromise = checkAluTablesExist();

describe("Quiz Composition", () => {
	beforeAll(async () => {
		const aluTablesExist = await aluTablesExistPromise;
		if (aluTablesExist) {
			await setupTestDatabase();
		}
	});

	beforeEach(async ({ skip }) => {
		const aluTablesExist = await aluTablesExistPromise;
		if (!aluTablesExist) {
			skip();
			return;
		}
		vi.clearAllMocks();
	});

	describe("getAluQuestions", () => {
		it("should return questions for an ALU ordered by num", async () => {
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);

			// Create 5 questions in random order
			await createTestAluQuestion(alu.id, { num: 3, text: "Question 3" });
			await createTestAluQuestion(alu.id, { num: 1, text: "Question 1" });
			await createTestAluQuestion(alu.id, { num: 5, text: "Question 5" });
			await createTestAluQuestion(alu.id, { num: 2, text: "Question 2" });
			await createTestAluQuestion(alu.id, { num: 4, text: "Question 4" });

			const questions = await getAluQuestions(alu.id);

			expect(questions).toHaveLength(5);
			expect(questions[0].text).toBe("Question 1");
			expect(questions[1].text).toBe("Question 2");
			expect(questions[2].text).toBe("Question 3");
			expect(questions[3].text).toBe("Question 4");
			expect(questions[4].text).toBe("Question 5");

			// All should be marked as ALU questions
			for (const q of questions) {
				expect(q.questionType).toBe("alu");
				expect(q.sourceAluId).toBe(alu.id);
			}
		});

		it("should return empty array for ALU with no questions", async () => {
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);

			const questions = await getAluQuestions(alu.id);

			expect(questions).toHaveLength(0);
		});

		it("should return correct options array", async () => {
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);

			const customOptions = ["Apple", "Banana", "Cherry", "Date"];
			await createTestAluQuestion(alu.id, {
				num: 1,
				options: customOptions,
				correctOption: 2,
			});

			const questions = await getAluQuestions(alu.id);

			expect(questions[0].options).toEqual(customOptions);
			expect(questions[0].correctOption).toBe(2);
		});
	});

	describe("getGapRecoveryQuestions", () => {
		it("should return questions from high-gap LOs in completed ALUs", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);

			// Create completed ALU with high-gap LO
			const completedAlu = await createTestAlu(zone.id, { num: 1 });
			const lo = await createTestAluLO(completedAlu.id, { num: 1 });
			const question = await createTestAluQuestion(completedAlu.id, { num: 1 });
			await createTestQuestionLoWeight(question.id, lo.id, 0.8);
			await createTestAluSession(completedAlu.id, user.id, {
				completedAt: new Date(),
			});
			await createTestKnowledgeGapScore(user.id, lo.id, { score: 0.7 }); // High gap

			// Create current ALU (not completed)
			const currentAlu = await createTestAlu(zone.id, { num: 2 });

			const questions = await getGapRecoveryQuestions(
				user.id,
				currentAlu.id,
				2,
			);

			expect(questions.length).toBeGreaterThanOrEqual(1);
			expect(questions[0].questionType).toBe("gap_recovery");
			expect(questions[0].sourceAluId).toBe(completedAlu.id);
		});

		it("should not return questions from the current ALU", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);

			// Create current ALU with high-gap LO
			const currentAlu = await createTestAlu(zone.id);
			const lo = await createTestAluLO(currentAlu.id, { num: 1 });
			const question = await createTestAluQuestion(currentAlu.id, { num: 1 });
			await createTestQuestionLoWeight(question.id, lo.id, 1.0);
			await createTestAluSession(currentAlu.id, user.id, {
				completedAt: new Date(),
			});
			await createTestKnowledgeGapScore(user.id, lo.id, { score: 0.8 });

			const questions = await getGapRecoveryQuestions(
				user.id,
				currentAlu.id,
				2,
			);

			// Should not include questions from current ALU
			for (const q of questions) {
				expect(q.sourceAluId).not.toBe(currentAlu.id);
			}
		});

		it("should not return questions from non-completed ALUs", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);

			// Create ALU that is NOT completed (no completedAt)
			const incompleteAlu = await createTestAlu(zone.id, { num: 1 });
			const lo = await createTestAluLO(incompleteAlu.id, { num: 1 });
			const question = await createTestAluQuestion(incompleteAlu.id, {
				num: 1,
			});
			await createTestQuestionLoWeight(question.id, lo.id, 1.0);
			await createTestAluSession(incompleteAlu.id, user.id, {
				completedAt: null, // Not completed
			});
			await createTestKnowledgeGapScore(user.id, lo.id, { score: 0.9 });

			// Create current ALU
			const currentAlu = await createTestAlu(zone.id, { num: 2 });

			const questions = await getGapRecoveryQuestions(
				user.id,
				currentAlu.id,
				2,
			);

			// Should not include questions from incomplete ALU
			for (const q of questions) {
				expect(q.sourceAluId).not.toBe(incompleteAlu.id);
			}
		});

		it("should order by highest gap score first", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);

			// Create two completed ALUs with different gap scores
			const alu1 = await createTestAlu(zone.id, { num: 1 });
			const lo1 = await createTestAluLO(alu1.id, { num: 1 });
			const q1 = await createTestAluQuestion(alu1.id, { num: 1 });
			await createTestQuestionLoWeight(q1.id, lo1.id, 1.0);
			await createTestAluSession(alu1.id, user.id, { completedAt: new Date() });
			await createTestKnowledgeGapScore(user.id, lo1.id, { score: 0.6 }); // Lower gap

			const alu2 = await createTestAlu(zone.id, { num: 2 });
			const lo2 = await createTestAluLO(alu2.id, { num: 1 });
			const q2 = await createTestAluQuestion(alu2.id, { num: 1 });
			await createTestQuestionLoWeight(q2.id, lo2.id, 1.0);
			await createTestAluSession(alu2.id, user.id, { completedAt: new Date() });
			await createTestKnowledgeGapScore(user.id, lo2.id, { score: 0.9 }); // Higher gap

			// Current ALU
			const currentAlu = await createTestAlu(zone.id, { num: 3 });

			const questions = await getGapRecoveryQuestions(
				user.id,
				currentAlu.id,
				10,
			);

			// Higher gap should come first
			const alu2Index = questions.findIndex((q) => q.sourceAluId === alu2.id);
			const alu1Index = questions.findIndex((q) => q.sourceAluId === alu1.id);

			if (alu2Index !== -1 && alu1Index !== -1) {
				expect(alu2Index).toBeLessThan(alu1Index);
			}
		});
	});

	describe("getSpacedRepetitionQuestions", () => {
		it("should return questions from mastered LOs not answered recently", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);

			// Create completed ALU with mastered LO answered 10 days ago
			const completedAlu = await createTestAlu(zone.id, { num: 1 });
			const lo = await createTestAluLO(completedAlu.id, { num: 1 });
			const question = await createTestAluQuestion(completedAlu.id, { num: 1 });
			await createTestQuestionLoWeight(question.id, lo.id, 1.0);
			await createTestAluSession(completedAlu.id, user.id, {
				completedAt: new Date(),
			});

			const tenDaysAgo = new Date();
			tenDaysAgo.setDate(tenDaysAgo.getDate() - 10);
			await createTestKnowledgeGapScore(user.id, lo.id, {
				score: 0.1, // Mastered
				lastAnsweredAt: tenDaysAgo,
			});

			// Create current ALU
			const currentAlu = await createTestAlu(zone.id, { num: 2 });

			const questions = await getSpacedRepetitionQuestions(
				user.id,
				currentAlu.id,
				2,
			);

			expect(questions.length).toBeGreaterThanOrEqual(1);
			expect(questions[0].questionType).toBe("spaced_repetition");
			expect(questions[0].sourceAluId).toBe(completedAlu.id);
		});

		it("should not return questions answered within 7 days", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);

			// Create completed ALU with mastered LO answered 3 days ago
			const completedAlu = await createTestAlu(zone.id, { num: 1 });
			const lo = await createTestAluLO(completedAlu.id, { num: 1 });
			const question = await createTestAluQuestion(completedAlu.id, { num: 1 });
			await createTestQuestionLoWeight(question.id, lo.id, 1.0);
			await createTestAluSession(completedAlu.id, user.id, {
				completedAt: new Date(),
			});

			const threeDaysAgo = new Date();
			threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);
			await createTestKnowledgeGapScore(user.id, lo.id, {
				score: 0.1, // Mastered
				lastAnsweredAt: threeDaysAgo, // Too recent
			});

			// Create current ALU
			const currentAlu = await createTestAlu(zone.id, { num: 2 });

			const questions = await getSpacedRepetitionQuestions(
				user.id,
				currentAlu.id,
				2,
			);

			// Should not include recently answered questions
			for (const q of questions) {
				expect(q.sourceAluId).not.toBe(completedAlu.id);
			}
		});

		it("should order by oldest lastAnsweredAt first", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);

			// Create two completed ALUs with different lastAnsweredAt
			const alu1 = await createTestAlu(zone.id, { num: 1 });
			const lo1 = await createTestAluLO(alu1.id, { num: 1 });
			const q1 = await createTestAluQuestion(alu1.id, { num: 1 });
			await createTestQuestionLoWeight(q1.id, lo1.id, 1.0);
			await createTestAluSession(alu1.id, user.id, { completedAt: new Date() });

			const eightDaysAgo = new Date();
			eightDaysAgo.setDate(eightDaysAgo.getDate() - 8);
			await createTestKnowledgeGapScore(user.id, lo1.id, {
				score: 0.1,
				lastAnsweredAt: eightDaysAgo,
			});

			const alu2 = await createTestAlu(zone.id, { num: 2 });
			const lo2 = await createTestAluLO(alu2.id, { num: 1 });
			const q2 = await createTestAluQuestion(alu2.id, { num: 1 });
			await createTestQuestionLoWeight(q2.id, lo2.id, 1.0);
			await createTestAluSession(alu2.id, user.id, { completedAt: new Date() });

			const twentyDaysAgo = new Date();
			twentyDaysAgo.setDate(twentyDaysAgo.getDate() - 20);
			await createTestKnowledgeGapScore(user.id, lo2.id, {
				score: 0.2,
				lastAnsweredAt: twentyDaysAgo, // Older
			});

			// Current ALU
			const currentAlu = await createTestAlu(zone.id, { num: 3 });

			const questions = await getSpacedRepetitionQuestions(
				user.id,
				currentAlu.id,
				10,
			);

			// Older should come first
			const alu2Index = questions.findIndex((q) => q.sourceAluId === alu2.id);
			const alu1Index = questions.findIndex((q) => q.sourceAluId === alu1.id);

			if (alu2Index !== -1 && alu1Index !== -1) {
				expect(alu2Index).toBeLessThan(alu1Index);
			}
		});
	});

	describe("composeQuiz", () => {
		it("should combine ALU questions with gap recovery and spaced repetition", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);

			// Create current ALU with 5 questions
			const currentAlu = await createTestAlu(zone.id, { num: 3 });
			for (let i = 1; i <= 5; i++) {
				await createTestAluQuestion(currentAlu.id, { num: i });
			}

			const result = await composeQuiz({
				aluId: currentAlu.id,
				userId: user.id,
			});

			// Should have at least the 5 ALU questions
			expect(result.aluQuestionCount).toBe(5);
			expect(
				result.questions.filter((q) => q.questionType === "alu"),
			).toHaveLength(5);

			// Gap recovery and spaced rep counts depend on user's history
			expect(result.gapRecoveryCount).toBeGreaterThanOrEqual(0);
			expect(result.spacedRepetitionCount).toBeGreaterThanOrEqual(0);
		});

		it("should return correct question structure", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);

			await createTestAluQuestion(alu.id, {
				num: 1,
				text: "Test question",
				options: ["A", "B", "C", "D"],
				correctOption: 1,
			});

			const result = await composeQuiz({
				aluId: alu.id,
				userId: user.id,
			});

			const question = result.questions[0];
			expect(question).toHaveProperty("id");
			expect(question).toHaveProperty("num");
			expect(question).toHaveProperty("text");
			expect(question).toHaveProperty("options");
			expect(question).toHaveProperty("correctOption");
			expect(question).toHaveProperty("questionType");
			expect(question).toHaveProperty("sourceAluId");
		});
	});

	describe("hasCompletedAlu", () => {
		it("should return true when ALU is completed", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);

			await createTestAluSession(alu.id, user.id, {
				completedAt: new Date(),
			});

			const result = await hasCompletedAlu(user.id, alu.id);

			expect(result).toBe(true);
		});

		it("should return false when ALU is not completed", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);

			await createTestAluSession(alu.id, user.id, {
				completedAt: null,
			});

			const result = await hasCompletedAlu(user.id, alu.id);

			expect(result).toBe(false);
		});

		it("should return false when no session exists", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);

			const result = await hasCompletedAlu(user.id, alu.id);

			expect(result).toBe(false);
		});
	});

	describe("getKGSStats", () => {
		it("should return correct statistics for user with KGS records", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);

			// Create LOs with different scores
			const lo1 = await createTestAluLO(alu.id, { num: 1 });
			const lo2 = await createTestAluLO(alu.id, { num: 2 });
			const lo3 = await createTestAluLO(alu.id, { num: 3 });

			await createTestKnowledgeGapScore(user.id, lo1.id, { score: 0.1 }); // Mastered
			await createTestKnowledgeGapScore(user.id, lo2.id, { score: 0.2 }); // Mastered
			await createTestKnowledgeGapScore(user.id, lo3.id, { score: 0.7 }); // Gap

			const stats = await getKGSStats(user.id);

			expect(stats.totalLOs).toBeGreaterThanOrEqual(3);
			expect(stats.masteredCount).toBeGreaterThanOrEqual(2);
			expect(stats.gapCount).toBeGreaterThanOrEqual(1);
			expect(stats.averageScore).toBeGreaterThan(0);
		});

		it("should return zeros for user with no KGS records", async () => {
			const user = await createTestUser();

			const stats = await getKGSStats(user.id);

			expect(stats.totalLOs).toBe(0);
			expect(stats.masteredCount).toBe(0);
			expect(stats.gapCount).toBe(0);
			expect(stats.averageScore).toBe(0);
		});
	});

	describe("composeQuiz - deduplication and edge cases", () => {
		it("should not include duplicate questions across gap recovery and spaced repetition", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);

			// Create completed ALU with a question that qualifies for BOTH gap recovery and spaced repetition
			const completedAlu = await createTestAlu(zone.id, { num: 1 });
			const lo = await createTestAluLO(completedAlu.id, { num: 1 });
			const question = await createTestAluQuestion(completedAlu.id, {
				num: 1,
				text: "Shared question",
			});
			await createTestQuestionLoWeight(question.id, lo.id, 1.0);
			await createTestAluSession(completedAlu.id, user.id, {
				completedAt: new Date(),
			});

			// Score that could qualify for both: medium gap (for gap_recovery) and answered long ago (for spaced_rep)
			const tenDaysAgo = new Date();
			tenDaysAgo.setDate(tenDaysAgo.getDate() - 10);
			await createTestKnowledgeGapScore(user.id, lo.id, {
				score: 0.4, // Medium score - could be gap or spaced
				lastAnsweredAt: tenDaysAgo,
			});

			// Create current ALU
			const currentAlu = await createTestAlu(zone.id, { num: 2 });
			await createTestAluQuestion(currentAlu.id, {
				num: 1,
				text: "Current question",
			});

			const result = await composeQuiz({
				aluId: currentAlu.id,
				userId: user.id,
			});

			// Count occurrences of the shared question
			const sharedQuestionCount = result.questions.filter(
				(q) => q.id === question.id,
			).length;

			// Question should appear at most once
			expect(sharedQuestionCount).toBeLessThanOrEqual(1);

			// All question IDs should be unique
			const questionIds = result.questions.map((q) => q.id);
			const uniqueIds = new Set(questionIds);
			expect(uniqueIds.size).toBe(questionIds.length);
		});

		it("should return empty arrays when requesting more questions than available", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);

			// Only create 2 questions
			await createTestAluQuestion(alu.id, { num: 1 });
			await createTestAluQuestion(alu.id, { num: 2 });

			const result = await composeQuiz({
				aluId: alu.id,
				userId: user.id,
			});

			// Should only return the 2 available questions
			expect(result.aluQuestionCount).toBe(2);
			expect(
				result.questions.filter((q) => q.questionType === "alu"),
			).toHaveLength(2);
		});

		it("should handle ALU with no questions gracefully", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			// No questions created for this ALU

			const result = await composeQuiz({
				aluId: alu.id,
				userId: user.id,
			});

			expect(result.aluQuestionCount).toBe(0);
			expect(
				result.questions.filter((q) => q.questionType === "alu"),
			).toHaveLength(0);
		});

		it("should maintain question type labels correctly", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);

			// Create completed ALU with high-gap LO for gap recovery
			const completedAlu = await createTestAlu(zone.id, { num: 1 });
			const lo = await createTestAluLO(completedAlu.id, { num: 1 });
			const gapQuestion = await createTestAluQuestion(completedAlu.id, {
				num: 1,
				text: "Gap recovery question",
			});
			await createTestQuestionLoWeight(gapQuestion.id, lo.id, 1.0);
			await createTestAluSession(completedAlu.id, user.id, {
				completedAt: new Date(),
			});
			await createTestKnowledgeGapScore(user.id, lo.id, { score: 0.8 }); // High gap

			// Create current ALU
			const currentAlu = await createTestAlu(zone.id, { num: 2 });
			await createTestAluQuestion(currentAlu.id, {
				num: 1,
				text: "Current ALU question",
			});

			const result = await composeQuiz({
				aluId: currentAlu.id,
				userId: user.id,
			});

			// Verify question types are correctly assigned
			const aluQuestions = result.questions.filter(
				(q) => q.questionType === "alu",
			);
			const gapRecoveryQuestions = result.questions.filter(
				(q) => q.questionType === "gap_recovery",
			);

			for (const q of aluQuestions) {
				expect(q.sourceAluId).toBe(currentAlu.id);
			}

			for (const q of gapRecoveryQuestions) {
				expect(q.sourceAluId).not.toBe(currentAlu.id);
			}
		});

		it("should respect limit parameters for gap recovery and spaced repetition", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);

			// Create multiple completed ALUs with high-gap LOs
			for (let i = 1; i <= 5; i++) {
				const completedAlu = await createTestAlu(zone.id, { num: i });
				const lo = await createTestAluLO(completedAlu.id, { num: 1 });
				const question = await createTestAluQuestion(completedAlu.id, {
					num: 1,
				});
				await createTestQuestionLoWeight(question.id, lo.id, 1.0);
				await createTestAluSession(completedAlu.id, user.id, {
					completedAt: new Date(),
				});
				await createTestKnowledgeGapScore(user.id, lo.id, { score: 0.9 });
			}

			// Create current ALU
			const currentAlu = await createTestAlu(zone.id, { num: 6 });
			await createTestAluQuestion(currentAlu.id, { num: 1 });

			// Get limited gap recovery questions
			const gapQuestions = await getGapRecoveryQuestions(
				user.id,
				currentAlu.id,
				2,
			);

			// Should not exceed the limit
			expect(gapQuestions.length).toBeLessThanOrEqual(2);
		});
	});

	describe("edge cases - threshold boundaries", () => {
		it("should NOT include questions at gap threshold boundary (0.5) - requires > 0.5", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);

			const completedAlu = await createTestAlu(zone.id, { num: 1 });
			const lo = await createTestAluLO(completedAlu.id, { num: 1 });
			const question = await createTestAluQuestion(completedAlu.id, { num: 1 });
			await createTestQuestionLoWeight(question.id, lo.id, 1.0);
			await createTestAluSession(completedAlu.id, user.id, {
				completedAt: new Date(),
			});
			await createTestKnowledgeGapScore(user.id, lo.id, { score: 0.5 }); // Exactly at boundary

			const currentAlu = await createTestAlu(zone.id, { num: 2 });

			const gapQuestions = await getGapRecoveryQuestions(
				user.id,
				currentAlu.id,
				5,
			);

			// Score of exactly 0.5 should NOT be included (query uses > 0.5)
			const foundQuestion = gapQuestions.find((q) => q.id === question.id);
			expect(foundQuestion).toBeUndefined();
		});

		it("should include questions just above gap threshold (0.51)", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);

			const completedAlu = await createTestAlu(zone.id, { num: 1 });
			const lo = await createTestAluLO(completedAlu.id, { num: 1 });
			const question = await createTestAluQuestion(completedAlu.id, { num: 1 });
			await createTestQuestionLoWeight(question.id, lo.id, 1.0);
			await createTestAluSession(completedAlu.id, user.id, {
				completedAt: new Date(),
			});
			await createTestKnowledgeGapScore(user.id, lo.id, { score: 0.51 }); // Just above boundary

			const currentAlu = await createTestAlu(zone.id, { num: 2 });

			const gapQuestions = await getGapRecoveryQuestions(
				user.id,
				currentAlu.id,
				5,
			);

			// Score of 0.51 should be included (> 0.5)
			const foundQuestion = gapQuestions.find((q) => q.id === question.id);
			expect(foundQuestion).toBeDefined();
		});

		it("should NOT include questions at mastery threshold boundary (0.3) - requires < 0.3", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);

			const completedAlu = await createTestAlu(zone.id, { num: 1 });
			const lo = await createTestAluLO(completedAlu.id, { num: 1 });
			const question = await createTestAluQuestion(completedAlu.id, { num: 1 });
			await createTestQuestionLoWeight(question.id, lo.id, 1.0);
			await createTestAluSession(completedAlu.id, user.id, {
				completedAt: new Date(),
			});

			const eightDaysAgo = new Date();
			eightDaysAgo.setDate(eightDaysAgo.getDate() - 8);
			await createTestKnowledgeGapScore(user.id, lo.id, {
				score: 0.3, // Exactly at mastery boundary
				lastAnsweredAt: eightDaysAgo,
			});

			const currentAlu = await createTestAlu(zone.id, { num: 2 });

			const spacedQuestions = await getSpacedRepetitionQuestions(
				user.id,
				currentAlu.id,
				5,
			);

			// Score of exactly 0.3 should NOT be included (query uses < 0.3)
			const foundQuestion = spacedQuestions.find((q) => q.id === question.id);
			expect(foundQuestion).toBeUndefined();
		});

		it("should include questions just below mastery threshold (0.29)", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);

			const completedAlu = await createTestAlu(zone.id, { num: 1 });
			const lo = await createTestAluLO(completedAlu.id, { num: 1 });
			const question = await createTestAluQuestion(completedAlu.id, { num: 1 });
			await createTestQuestionLoWeight(question.id, lo.id, 1.0);
			await createTestAluSession(completedAlu.id, user.id, {
				completedAt: new Date(),
			});

			const eightDaysAgo = new Date();
			eightDaysAgo.setDate(eightDaysAgo.getDate() - 8);
			await createTestKnowledgeGapScore(user.id, lo.id, {
				score: 0.29, // Just below mastery boundary
				lastAnsweredAt: eightDaysAgo,
			});

			const currentAlu = await createTestAlu(zone.id, { num: 2 });

			const spacedQuestions = await getSpacedRepetitionQuestions(
				user.id,
				currentAlu.id,
				5,
			);

			// Score of 0.29 should be included (< 0.3)
			const foundQuestion = spacedQuestions.find((q) => q.id === question.id);
			expect(foundQuestion).toBeDefined();
		});

		it("should include questions answered more than 7 days ago for spaced repetition", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);

			const completedAlu = await createTestAlu(zone.id, { num: 1 });
			const lo = await createTestAluLO(completedAlu.id, { num: 1 });
			const question = await createTestAluQuestion(completedAlu.id, { num: 1 });
			await createTestQuestionLoWeight(question.id, lo.id, 1.0);
			await createTestAluSession(completedAlu.id, user.id, {
				completedAt: new Date(),
			});

			// 8 days ago (more than 7)
			const eightDaysAgo = new Date();
			eightDaysAgo.setDate(eightDaysAgo.getDate() - 8);
			await createTestKnowledgeGapScore(user.id, lo.id, {
				score: 0.2,
				lastAnsweredAt: eightDaysAgo,
			});

			const currentAlu = await createTestAlu(zone.id, { num: 2 });

			const spacedQuestions = await getSpacedRepetitionQuestions(
				user.id,
				currentAlu.id,
				5,
			);

			// More than 7 days ago should be included
			const foundQuestion = spacedQuestions.find((q) => q.id === question.id);
			expect(foundQuestion).toBeDefined();
		});
	});
});
