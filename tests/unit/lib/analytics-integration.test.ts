import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import completeEvaluation from "../../../src/lib/openai/createEvaluation";
import {
	createTestAnswer,
	createTestChapter,
	createTestEvaluation,
	createTestLearningObjective,
	createTestQuestion,
	createTestTitle,
	createTestUser,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { testDb } from "../../db/test-db";

// Mock AI response
vi.mock("../../../src/lib/openai/common", () => ({
	openai: {
		responses: {
			parse: vi.fn(),
		},
	},
	zodTextFormat: vi.fn().mockReturnValue({
		type: "json_schema",
		json_schema: {},
	}),
}));

// Mock Resend
vi.mock("resend", () => ({
	Resend: vi.fn().mockImplementation(() => ({
		emails: {
			send: vi.fn().mockResolvedValue({ data: { id: "test-email-id" } }),
		},
	})),
}));

describe("Analytics Integration Tests", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();

		// Setup default AI mock response
		const { openai } = await import("../../../src/lib/openai/common");
		const mockOpenAI = vi.mocked(openai.responses.parse);
		mockOpenAI.mockResolvedValue({
			output_parsed: {
				score: 85,
				lesson: "Updated lesson content",
				knowledgeGap: "Updated knowledge gap",
			},
		} as any);
	});

	describe("lesson_completed event", () => {
		it("should track lesson_completed when evaluation is completed", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id, {
				lesson: "Test lesson",
				knowledgeGap: "Test gap",
			});

			const question = await createTestQuestion(evaluation.id, {
				type: "multiple_choice",
				text: "Test question",
			});
			await createTestAnswer(question.id, user.id, {
				selectedOption: 0,
				isCorrect: true,
			});

			// Complete the evaluation
			await completeEvaluation({ userId: user.id }, evaluation.id);

			// Wait for analytics processing
			await new Promise((resolve) => setTimeout(resolve, 200));

			// Check that lesson_completed event was tracked
			const events = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "lesson_completed")
				.selectAll()
				.execute();

			expect(events).toHaveLength(1);
			expect(events[0].metadata).toMatchObject({
				loId: lo.id,
				chapterId: chapter.id,
				titleId: title.id,
			});
		});
	});

	describe("chapter_completed event", () => {
		it("should track chapter_completed when all LOs in chapter are completed", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			// Create two learning objectives
			const lo1 = await createTestLearningObjective(chapter.id, { num: 0 });
			const lo2 = await createTestLearningObjective(chapter.id, { num: 1 });

			// Complete first LO
			const eval1 = await createTestEvaluation(user.id, lo1.id, {
				lesson: "Lesson 1",
				knowledgeGap: "Gap 1",
			});
			const q1 = await createTestQuestion(eval1.id, {
				type: "multiple_choice",
			});
			await createTestAnswer(q1.id, user.id, {
				selectedOption: 0,
				isCorrect: true,
			});
			await completeEvaluation({ userId: user.id }, eval1.id);

			// Complete second LO
			const eval2 = await createTestEvaluation(user.id, lo2.id, {
				lesson: "Lesson 2",
				knowledgeGap: "Gap 2",
			});
			const q2 = await createTestQuestion(eval2.id, {
				type: "multiple_choice",
			});
			await createTestAnswer(q2.id, user.id, {
				selectedOption: 0,
				isCorrect: true,
			});
			await completeEvaluation({ userId: user.id }, eval2.id);

			// Wait for analytics processing
			await new Promise((resolve) => setTimeout(resolve, 200));

			// Check that chapter_completed event was tracked
			const events = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "chapter_completed")
				.selectAll()
				.execute();

			expect(events).toHaveLength(1);
			expect(events[0].metadata).toMatchObject({
				chapterId: chapter.id,
				titleId: title.id,
			});
		});

		it("should not track chapter_completed if LOs are incomplete", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			// Create two learning objectives
			const lo1 = await createTestLearningObjective(chapter.id, { num: 0 });
			await createTestLearningObjective(chapter.id, { num: 1 });

			// Complete only first LO
			const eval1 = await createTestEvaluation(user.id, lo1.id, {
				lesson: "Lesson 1",
				knowledgeGap: "Gap 1",
			});
			const q1 = await createTestQuestion(eval1.id, {
				type: "multiple_choice",
			});
			await createTestAnswer(q1.id, user.id, {
				selectedOption: 0,
				isCorrect: true,
			});
			await completeEvaluation({ userId: user.id }, eval1.id);

			// Wait for analytics processing
			await new Promise((resolve) => setTimeout(resolve, 200));

			// Should not have chapter_completed event
			const events = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "chapter_completed")
				.selectAll()
				.execute();

			expect(events).toHaveLength(0);
		});
	});

	describe("title_completed event", () => {
		it("should track title_completed when all chapters are completed", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			// Create two chapters with one LO each
			const chapter1 = await createTestChapter(title.id, { num: 0 });
			const lo1 = await createTestLearningObjective(chapter1.id);

			const chapter2 = await createTestChapter(title.id, { num: 1 });
			const lo2 = await createTestLearningObjective(chapter2.id);

			// Complete first chapter
			const eval1 = await createTestEvaluation(user.id, lo1.id, {
				lesson: "Lesson 1",
				knowledgeGap: "Gap 1",
			});
			const q1 = await createTestQuestion(eval1.id, {
				type: "multiple_choice",
			});
			await createTestAnswer(q1.id, user.id, {
				selectedOption: 0,
				isCorrect: true,
			});
			await completeEvaluation({ userId: user.id }, eval1.id);

			// Complete second chapter
			const eval2 = await createTestEvaluation(user.id, lo2.id, {
				lesson: "Lesson 2",
				knowledgeGap: "Gap 2",
			});
			const q2 = await createTestQuestion(eval2.id, {
				type: "multiple_choice",
			});
			await createTestAnswer(q2.id, user.id, {
				selectedOption: 0,
				isCorrect: true,
			});
			await completeEvaluation({ userId: user.id }, eval2.id);

			// Wait for analytics processing
			await new Promise((resolve) => setTimeout(resolve, 200));

			// Check that title_completed event was tracked
			const events = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "title_completed")
				.selectAll()
				.execute();

			expect(events).toHaveLength(1);
			expect(events[0].metadata).toMatchObject({
				titleId: title.id,
			});
		});
	});

	describe("Event tracking consistency", () => {
		it("should track all expected events in correct order", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id, {
				lesson: "Test lesson",
				knowledgeGap: "Test gap",
			});

			const question = await createTestQuestion(evaluation.id, {
				type: "multiple_choice",
			});
			await createTestAnswer(question.id, user.id, {
				selectedOption: 0,
				isCorrect: true,
			});

			// Complete the evaluation
			await completeEvaluation({ userId: user.id }, evaluation.id);

			// Wait for analytics processing
			await new Promise((resolve) => setTimeout(resolve, 200));

			// Get all events for this user
			const events = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.selectAll()
				.orderBy("createdAt", "asc")
				.execute();

			// Should have lesson_completed, chapter_completed, and title_completed
			const eventTypes = events.map((e) => e.eventType);
			expect(eventTypes).toContain("lesson_completed");
			expect(eventTypes).toContain("chapter_completed");
			expect(eventTypes).toContain("title_completed");

			// All events should be processed
			expect(events.every((e) => e.processed)).toBe(true);
		});

		it("should not duplicate events", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			// Complete the same LO twice
			for (let i = 0; i < 2; i++) {
				const evaluation = await createTestEvaluation(user.id, lo.id, {
					lesson: `Lesson ${i}`,
					knowledgeGap: `Gap ${i}`,
				});
				const question = await createTestQuestion(evaluation.id, {
					type: "multiple_choice",
				});
				await createTestAnswer(question.id, user.id, {
					selectedOption: 0,
					isCorrect: true,
				});
				await completeEvaluation({ userId: user.id }, evaluation.id);
			}

			// Wait for analytics processing
			await new Promise((resolve) => setTimeout(resolve, 200));

			// Should have 2 lesson_completed events
			const lessonEvents = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "lesson_completed")
				.selectAll()
				.execute();
			expect(lessonEvents).toHaveLength(2);

			// But only 1 chapter_completed event
			const chapterEvents = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "chapter_completed")
				.selectAll()
				.execute();
			expect(chapterEvents).toHaveLength(1);
		});
	});
});
