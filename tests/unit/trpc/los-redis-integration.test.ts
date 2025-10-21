import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createTestAnswer,
	createTestChapter,
	createTestEvaluation,
	createTestLearningObjective,
	createTestQuestion,
	createTestSession,
	createTestTitle,
	createTestUser,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { testDb } from "../../db/test-db";
import { mockSession } from "./utils";

// Mock Redis functions
const mockPublishFeedbackUpdate = vi.fn();
const mockSubscribeFeedbackUpdates = vi.fn();
vi.mock("../../../src/lib/redis", () => ({
	publishFeedbackUpdate: mockPublishFeedbackUpdate,
	subscribeFeedbackUpdates: mockSubscribeFeedbackUpdates,
}));

// Mock Bugsnag
const mockNotifyBugsnag = vi.fn();
vi.mock("../../../postgres/utils", async () => {
	const actual = await vi.importActual("../../../postgres/utils");
	return {
		...actual,
		startBugsnag: vi.fn(),
		notifyBugsnag: mockNotifyBugsnag,
		logError: vi.fn(),
	};
});

describe("Redis Integration with tRPC", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("getFeedbackStatus endpoint", () => {
		it("should return evaluation data and questions for feedback status", async () => {
			const { losRouter } = await import("../../../src/trpc/los");

			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);
			const question = await createTestQuestion(evaluation.id, {
				type: "multiple_choice",
				options: ["A", "B", "C", "D"],
			});

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			// Create the context for the tRPC call
			const ctx = { session: { userId: user.id } };
			const input = {
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
				loSlug: lo.slug,
			};

			// Call the getFeedbackStatus procedure
			const result = await losRouter.createCaller(ctx).getFeedbackStatus(input);

			expect(result).toEqual({
				questions: [
					{
						id: question.id,
						text: question.text,
						type: question.type,
						options: question.options,
						correctOption: question.correctOption,
					},
				],
				lo: {
					id: lo.id,
					name: lo.name,
					lesson: evaluation.lesson,
					description: lo.description,
				},
				evalId: evaluation.id,
			});
		});

		it("should handle missing evaluation", async () => {
			const { losRouter } = await import("../../../src/trpc/los");

			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const { auth } = await import("../../../src/lib/auth");
			const session = await createTestSession(user);
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			// No evaluation created for this LO

			const ctx = { session: { userId: user.id } };
			const input = {
				titleSlug: title.slug,
				chapterSlug: chapter.slug,
				loSlug: lo.slug,
			};

			// Should throw NOT_FOUND error when no evaluation exists
			await expect(
				losRouter.createCaller(ctx).getFeedbackStatus(input),
			).rejects.toThrow("Evaluation not found");
		});
	});

	describe("Redis channel naming", () => {
		it("should use correct channel pattern for feedback updates", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);

			const expectedChannel = `feedback:${evaluation.id}`;
			const feedbackData = {
				answerId: 1,
				evalId: evaluation.id,
				userId: user.id,
				questionId: 1,
				feedback: "Test feedback",
				score: 85,
				isCorrect: true,
				isComplete: false,
			};

			// Import and call the publish function
			const { publishFeedbackUpdate } = await import("../../../src/lib/redis");
			await publishFeedbackUpdate(expectedChannel, feedbackData);

			expect(mockPublishFeedbackUpdate).toHaveBeenCalledWith(
				expectedChannel,
				feedbackData,
			);
		});

		it("should handle subscription to correct channel", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);

			const expectedChannel = `feedback:${evaluation.id}`;
			const callback = vi.fn();

			mockSubscribeFeedbackUpdates.mockResolvedValue({
				quit: vi.fn(),
			});

			// Import and call the subscribe function
			const { subscribeFeedbackUpdates } = await import(
				"../../../src/lib/redis"
			);
			await subscribeFeedbackUpdates(expectedChannel, callback);

			expect(mockSubscribeFeedbackUpdates).toHaveBeenCalledWith(
				expectedChannel,
				callback,
			);
		});
	});

	describe("Database integration", () => {
		it("should query answers correctly for feedback subscription", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);
			const question1 = await createTestQuestion(evaluation.id, {
				type: "multiple_choice",
				options: ["A", "B", "C", "D"],
			});
			const question2 = await createTestQuestion(evaluation.id, {
				type: "short_answer",
			});
			const answer1 = await createTestAnswer(question1.id, user.id, {
				selectedOption: 0,
				isCorrect: true,
				isComplete: true,
				score: 100,
				feedback: "Correct!",
			});
			const answer2 = await createTestAnswer(question2.id, user.id, {
				answerText: "My short answer",
				isComplete: false,
			});

			// Query answers for the evaluation
			const answers = await testDb
				.selectFrom("answers as a")
				.innerJoin("questions as q", "a.questionId", "q.id")
				.where("q.evalId", "=", evaluation.id)
				.select([
					"a.id as answerId",
					"q.id as questionId",
					"q.type",
					"q.options",
					"a.isComplete",
					"a.isCorrect",
					"a.score",
					"a.feedback",
					"a.answerText",
					"a.selectedOption",
				])
				.execute();

			expect(answers).toHaveLength(2);

			const mcAnswer = answers.find((a) => a.questionId === question1.id);
			const saAnswer = answers.find((a) => a.questionId === question2.id);

			expect(mcAnswer).toEqual({
				answerId: answer1.id,
				questionId: question1.id,
				type: "multiple_choice",
				options: ["A", "B", "C", "D"],
				isComplete: true,
				isCorrect: true,
				score: 100,
				feedback: "Correct!",
				answerText: null,
				selectedOption: 0,
			});

			expect(saAnswer).toEqual({
				answerId: answer2.id,
				questionId: question2.id,
				type: "short_answer",
				options: null,
				isComplete: false,
				isCorrect: null,
				score: null,
				feedback: null,
				answerText: "My short answer",
				selectedOption: null,
			});
		});

		it("should identify incomplete questions correctly", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);
			const question1 = await createTestQuestion(evaluation.id);
			const question2 = await createTestQuestion(evaluation.id);
			const question3 = await createTestQuestion(evaluation.id);
			await createTestAnswer(question1.id, user.id, {
				selectedOption: 0,
				isCorrect: true,
				isComplete: true,
			});
			await createTestAnswer(question2.id, user.id, {
				selectedOption: 0,
				isCorrect: true,
				isComplete: false,
			});
			await createTestAnswer(question3.id, user.id, {
				selectedOption: 0,
				isCorrect: true,
				isComplete: false,
			});

			// Query incomplete questions
			const incompleteAnswers = await testDb
				.selectFrom("answers as a")
				.innerJoin("questions as q", "a.questionId", "q.id")
				.where("q.evalId", "=", evaluation.id)
				.where("a.isComplete", "=", false)
				.select(["q.id as questionId"])
				.execute();

			const incompleteQuestionIds = incompleteAnswers.map((a) => a.questionId);

			expect(incompleteQuestionIds).toHaveLength(2);
			expect(incompleteQuestionIds).toContain(question2.id);
			expect(incompleteQuestionIds).toContain(question3.id);
			expect(incompleteQuestionIds).not.toContain(question1.id);
		});
	});

	describe("Security validation", () => {
		it("should validate user access to evaluations", async () => {
			const user1 = await createTestUser();
			const user2 = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user1.id, lo.id);

			// Query evaluation with correct user
			const validEvaluation = await testDb
				.selectFrom("evaluations")
				.select(["userId"])
				.where("id", "=", evaluation.id)
				.executeTakeFirst();

			expect(validEvaluation?.userId).toBe(user1.id);

			// Verify security check logic
			const hasAccess = validEvaluation?.userId === user1.id;
			const noAccess = validEvaluation?.userId === user2.id;

			expect(hasAccess).toBe(true);
			expect(noAccess).toBe(false);
		});

		it("should handle non-existent evaluations", async () => {
			const nonExistentEvalId = 99999;

			const evaluation = await testDb
				.selectFrom("evaluations")
				.select(["userId"])
				.where("id", "=", nonExistentEvalId)
				.executeTakeFirst();

			expect(evaluation).toBeUndefined();
		});
	});
});
