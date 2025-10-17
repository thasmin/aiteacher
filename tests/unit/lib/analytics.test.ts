import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { trackAnalytics } from "../../../src/lib/analytics";
import {
	createTestChapter,
	createTestEvaluation,
	createTestLearningObjective,
	createTestTitle,
	createTestUser,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { testDb } from "../../db/test-db";

// Mock Resend (not currently used, but keeping for future email triggers)
vi.mock("resend", () => ({
	Resend: vi.fn(() => ({
		emails: {
			send: vi.fn(),
		},
	})),
}));

describe("Analytics System", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("trackAnalytics", () => {
		it("should store analytics event in database", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			await trackAnalytics("title_started", user.id, {
				titleId: title.id,
			});

			// Wait a bit for async processing
			await new Promise((resolve) => setTimeout(resolve, 100));

			const events = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "title_started")
				.selectAll()
				.execute();

			expect(events).toHaveLength(1);
			expect(events[0].eventType).toBe("title_started");
			expect(events[0].userId).toBe(user.id);
			expect(events[0].metadata).toEqual({ titleId: title.id });
		});

		it("should mark event as processed after handling", async () => {
			const user = await createTestUser();

			await trackAnalytics("user_registered", user.id, {
				email: user.email,
				name: user.name,
			});

			// Wait for processing
			await new Promise((resolve) => setTimeout(resolve, 100));

			const event = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "user_registered")
				.selectAll()
				.executeTakeFirst();

			expect(event?.processed).toBe(true);
		});

		it("should handle errors gracefully", async () => {
			const user = await createTestUser();

			// This should not throw even with invalid metadata
			await expect(
				trackAnalytics("lesson_started", user.id, {
					loId: 99999,
				}),
			).resolves.not.toThrow();
		});
	});

	describe("Event Types", () => {
		it("should track user_registered event", async () => {
			const user = await createTestUser();

			await trackAnalytics("user_registered", user.id, {
				email: user.email,
				name: user.name,
			});

			await new Promise((resolve) => setTimeout(resolve, 100));

			const event = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "user_registered")
				.selectAll()
				.executeTakeFirst();

			expect(event).toBeDefined();
			expect(event?.metadata).toMatchObject({
				email: user.email,
				name: user.name,
			});
		});

		it("should track title_started event", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			await trackAnalytics("title_started", user.id, {
				titleId: title.id,
			});

			await new Promise((resolve) => setTimeout(resolve, 100));

			const event = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "title_started")
				.selectAll()
				.executeTakeFirst();

			expect(event).toBeDefined();
			expect(event?.metadata).toMatchObject({
				titleId: title.id,
			});
		});

		it("should track lesson_started event", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);

			await trackAnalytics("lesson_started", user.id, {
				loId: lo.id,
				chapterId: chapter.id,
				titleId: title.id,
				evalId: evaluation.id,
				isPersonalized: false,
			});

			await new Promise((resolve) => setTimeout(resolve, 100));

			const event = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "lesson_started")
				.selectAll()
				.executeTakeFirst();

			expect(event).toBeDefined();
			expect(event?.metadata).toMatchObject({
				loId: lo.id,
				chapterId: chapter.id,
				titleId: title.id,
				evalId: evaluation.id,
				isPersonalized: false,
			});
		});

		it("should track lesson_completed event", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);

			await trackAnalytics("lesson_completed", user.id, {
				evalId: evaluation.id,
				loId: lo.id,
				chapterId: chapter.id,
				titleId: title.id,
				score: 85,
			});

			await new Promise((resolve) => setTimeout(resolve, 100));

			const event = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "lesson_completed")
				.selectAll()
				.executeTakeFirst();

			expect(event).toBeDefined();
			expect(event?.metadata).toMatchObject({
				score: 85,
			});
		});

		it("should track chapter_completed event", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			await trackAnalytics("chapter_completed", user.id, {
				chapterId: chapter.id,
				titleId: title.id,
				score: 90,
			});

			await new Promise((resolve) => setTimeout(resolve, 100));

			const event = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "chapter_completed")
				.selectAll()
				.executeTakeFirst();

			expect(event).toBeDefined();
			expect(event?.metadata).toMatchObject({
				chapterId: chapter.id,
				titleId: title.id,
				score: 90,
			});
		});

		it("should track title_completed event", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();

			await trackAnalytics("title_completed", user.id, {
				titleId: title.id,
				score: 88,
			});

			await new Promise((resolve) => setTimeout(resolve, 100));

			const event = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "title_completed")
				.selectAll()
				.executeTakeFirst();

			expect(event).toBeDefined();
			expect(event?.metadata).toMatchObject({
				titleId: title.id,
				score: 88,
			});
		});

		it("should track flashcards_viewed event", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			await trackAnalytics("flashcards_viewed", user.id, {
				chapterId: chapter.id,
				titleId: title.id,
				flashcardCount: 10,
			});

			await new Promise((resolve) => setTimeout(resolve, 100));

			const event = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "flashcards_viewed")
				.selectAll()
				.executeTakeFirst();

			expect(event).toBeDefined();
			expect(event?.metadata).toMatchObject({
				chapterId: chapter.id,
				titleId: title.id,
				flashcardCount: 10,
			});
		});

		it("should track personalized_lesson_generated event", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			await trackAnalytics("personalized_lesson_generated", user.id, {
				loId: lo.id,
				chapterId: chapter.id,
				titleId: title.id,
			});

			await new Promise((resolve) => setTimeout(resolve, 100));

			const event = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "personalized_lesson_generated")
				.selectAll()
				.executeTakeFirst();

			expect(event).toBeDefined();
			expect(event?.metadata).toMatchObject({
				loId: lo.id,
				chapterId: chapter.id,
				titleId: title.id,
			});
		});
	});
});
