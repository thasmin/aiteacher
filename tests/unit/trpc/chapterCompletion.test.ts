import { beforeAll, describe, expect, it } from "vitest";
import {
	createTestChapter,
	createTestEvaluation,
	createTestLearningObjective,
	createTestTitle,
	createTestUser,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";

describe("checkAllLearningObjectivesCompleted", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	it("should return true when all learning objectives are completed", async () => {
		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);

		// Create 3 learning objectives
		const lo1 = await createTestLearningObjective(chapter.id, { num: 0 });
		const lo2 = await createTestLearningObjective(chapter.id, { num: 1 });
		const lo3 = await createTestLearningObjective(chapter.id, { num: 2 });

		// Complete all learning objectives
		await createTestEvaluation(user.id, lo1.id, {
			completedAt: new Date(),
		});
		await createTestEvaluation(user.id, lo2.id, {
			completedAt: new Date(),
		});
		await createTestEvaluation(user.id, lo3.id, {
			completedAt: new Date(),
		});

		const { checkAllLearningObjectivesCompleted } = await import(
			"../../../src/trpc/chapters"
		);

		const result = await checkAllLearningObjectivesCompleted(
			chapter.id,
			user.id,
		);

		expect(result).toBe(true);
	});

	it("should return false when some learning objectives are incomplete", async () => {
		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);

		const lo1 = await createTestLearningObjective(chapter.id, { num: 0 });
		const lo2 = await createTestLearningObjective(chapter.id, { num: 1 });
		const lo3 = await createTestLearningObjective(chapter.id, { num: 2 });

		// Complete only 2 out of 3
		await createTestEvaluation(user.id, lo1.id, {
			completedAt: new Date(),
		});
		await createTestEvaluation(user.id, lo2.id, {
			completedAt: new Date(),
		});
		// lo3 not completed

		const { checkAllLearningObjectivesCompleted } = await import(
			"../../../src/trpc/chapters"
		);

		const result = await checkAllLearningObjectivesCompleted(
			chapter.id,
			user.id,
		);

		expect(result).toBe(false);
	});

	it("should return false when no learning objectives are completed", async () => {
		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);

		await createTestLearningObjective(chapter.id, { num: 0 });
		await createTestLearningObjective(chapter.id, { num: 1 });

		const { checkAllLearningObjectivesCompleted } = await import(
			"../../../src/trpc/chapters"
		);

		const result = await checkAllLearningObjectivesCompleted(
			chapter.id,
			user.id,
		);

		expect(result).toBe(false);
	});

	it("should return false when chapter has no learning objectives", async () => {
		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);

		const { checkAllLearningObjectivesCompleted } = await import(
			"../../../src/trpc/chapters"
		);

		const result = await checkAllLearningObjectivesCompleted(
			chapter.id,
			user.id,
		);

		expect(result).toBe(false);
	});

	it("should only consider the latest evaluation for each LO", async () => {
		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);

		const lo = await createTestLearningObjective(chapter.id);

		// Create multiple evaluations for the same LO
		// Earlier evaluation (not completed)
		await createTestEvaluation(user.id, lo.id, {
			completedAt: null,
			createdAt: new Date("2024-01-01"),
		});

		// Later evaluation (completed)
		await createTestEvaluation(user.id, lo.id, {
			completedAt: new Date("2024-01-02"),
			createdAt: new Date("2024-01-02"),
		});

		const { checkAllLearningObjectivesCompleted } = await import(
			"../../../src/trpc/chapters"
		);

		const result = await checkAllLearningObjectivesCompleted(
			chapter.id,
			user.id,
		);

		// Should be true because the latest evaluation is completed
		expect(result).toBe(true);
	});

	it("should be user-specific", async () => {
		const user1 = await createTestUser();
		const user2 = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);

		const lo = await createTestLearningObjective(chapter.id);

		// User 1 completes the LO
		await createTestEvaluation(user1.id, lo.id, {
			completedAt: new Date(),
		});

		// User 2 hasn't completed it
		const { checkAllLearningObjectivesCompleted } = await import(
			"../../../src/trpc/chapters"
		);

		const result1 = await checkAllLearningObjectivesCompleted(
			chapter.id,
			user1.id,
		);
		const result2 = await checkAllLearningObjectivesCompleted(
			chapter.id,
			user2.id,
		);

		expect(result1).toBe(true);
		expect(result2).toBe(false);
	});

	it("should use latest_lo_evaluations view correctly", async () => {
		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);

		const lo1 = await createTestLearningObjective(chapter.id, { num: 0 });
		const lo2 = await createTestLearningObjective(chapter.id, { num: 1 });

		// LO1: Create completed evaluation followed by incomplete one
		await createTestEvaluation(user.id, lo1.id, {
			completedAt: new Date("2024-01-01"),
			createdAt: new Date("2024-01-01"),
		});
		await createTestEvaluation(user.id, lo1.id, {
			completedAt: null,
			createdAt: new Date("2024-01-02"),
		});

		// LO2: Only completed evaluation
		await createTestEvaluation(user.id, lo2.id, {
			completedAt: new Date(),
		});

		const { checkAllLearningObjectivesCompleted } = await import(
			"../../../src/trpc/chapters"
		);

		const result = await checkAllLearningObjectivesCompleted(
			chapter.id,
			user.id,
		);

		// Should be false because LO1's latest evaluation is not completed
		expect(result).toBe(false);
	});

	it("should handle chapter with many LOs efficiently", async () => {
		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);

		// Create 10 learning objectives
		const los = await Promise.all(
			Array.from({ length: 10 }, (_, i) =>
				createTestLearningObjective(chapter.id, { num: i }),
			),
		);

		// Complete first 9
		for (const lo of los.slice(0, 9)) {
			await createTestEvaluation(user.id, lo.id, {
				completedAt: new Date(),
			});
		}

		const { checkAllLearningObjectivesCompleted } = await import(
			"../../../src/trpc/chapters"
		);

		const incompletResult = await checkAllLearningObjectivesCompleted(
			chapter.id,
			user.id,
		);
		expect(incompletResult).toBe(false);

		// Complete the last one
		await createTestEvaluation(user.id, los[9].id, {
			completedAt: new Date(),
		});

		const completeResult = await checkAllLearningObjectivesCompleted(
			chapter.id,
			user.id,
		);
		expect(completeResult).toBe(true);
	});

	it("should not count draft evaluations as completed", async () => {
		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);

		const lo = await createTestLearningObjective(chapter.id);

		// Create draft evaluation (completedAt = null)
		await createTestEvaluation(user.id, lo.id, {
			lesson: "Draft lesson",
			knowledgeGap: "Gap identified but not yet completed",
			completedAt: null,
		});

		const { checkAllLearningObjectivesCompleted } = await import(
			"../../../src/trpc/chapters"
		);

		const result = await checkAllLearningObjectivesCompleted(
			chapter.id,
			user.id,
		);

		expect(result).toBe(false);
	});

	it("should correctly identify completion after multiple study cycles", async () => {
		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);

		const lo = await createTestLearningObjective(chapter.id);

		// Study cycle 1: incomplete
		await createTestEvaluation(user.id, lo.id, {
			completedAt: new Date("2024-01-01"),
			createdAt: new Date("2024-01-01"),
		});

		// Study cycle 2: student tries again
		await createTestEvaluation(user.id, lo.id, {
			completedAt: new Date("2024-01-02"),
			createdAt: new Date("2024-01-02"),
		});

		const { checkAllLearningObjectivesCompleted } = await import(
			"../../../src/trpc/chapters"
		);

		const result = await checkAllLearningObjectivesCompleted(
			chapter.id,
			user.id,
		);

		expect(result).toBe(true);
	});
});
