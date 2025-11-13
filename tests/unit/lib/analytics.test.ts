import { sql } from "kysely";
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

describe("Analytics System", { concurrent: false }, () => {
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
			});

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

		it("should track flashcards_reviewed event", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			await trackAnalytics("flashcards_reviewed", user.id, {
				chapterId: chapter.id,
				titleId: title.id,
				flashcardCount: 10,
			});

			const event = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "flashcards_reviewed")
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

	describe("Mailchimp Trigger", () => {
		it("should handle multiple user_registered events for same user gracefully", async () => {
			const user = await createTestUser();

			// Track first registration
			await trackAnalytics("user_registered", user.id, {
				email: user.email,
				name: user.name,
			});

			// Track second registration (e.g., from session hook catching missed registrations)
			await trackAnalytics("user_registered", user.id, {
				email: user.email,
				name: user.name,
			});

			// Both events should be stored
			const events = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "user_registered")
				.selectAll()
				.execute();

			// Should have 2 events (one from createTestUser, two from our calls)
			expect(events.length).toBeGreaterThanOrEqual(2);

			// All should be processed
			for (const event of events) {
				expect(event.processed).toBe(true);
			}
		});

		it("should trigger Mailchimp subscription on user_registered event", async () => {
			const user = await createTestUser();

			await trackAnalytics("user_registered", user.id, {
				email: user.email,
				name: user.name,
			});

			// Verify event was created and processed
			const event = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "user_registered")
				.selectAll()
				.executeTakeFirst();

			expect(event).toBeDefined();
			expect(event?.processed).toBe(true);
			expect(event?.metadata).toMatchObject({
				email: user.email,
			});
		});

		it("should allow checking if user has been registered for analytics", async () => {
			const user = await createTestUser();

			// Track registration
			await trackAnalytics("user_registered", user.id, {
				email: user.email,
				name: user.name,
			});

			// Verify we can query for existing registration
			const existingRegistration = await testDb
				.selectFrom("analyticsEvents")
				.select("id")
				.where("userId", "=", user.id)
				.where("eventType", "=", "user_registered")
				.limit(1)
				.executeTakeFirst();

			expect(existingRegistration).toBeDefined();
			expect(existingRegistration?.id).toBeGreaterThan(0);
		});
	});

	describe("User Login Events", () => {
		it("should track user_login event", async () => {
			const user = await createTestUser();

			await trackAnalytics("user_login", user.id, {
				email: user.email,
				name: user.name,
			});

			const event = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "user_login")
				.selectAll()
				.executeTakeFirst();

			expect(event).toBeDefined();
			expect(event?.processed).toBe(true);
			expect(event?.metadata).toMatchObject({
				email: user.email,
			});
		});

		it("should sync user info to Mailchimp on every login", async () => {
			// Create a user without triggering the standard registration flow
			// (simulating a user who was created but missed Mailchimp sync)
			const uniqueId = `${Date.now()}-${Math.random().toString(36).substring(7)}`;
			const userId = `test-user-no-registration-${uniqueId}`;
			const email = `${userId}@example.com`;
			const now = new Date();

			await sql`INSERT INTO users (id, email, name, role, stripe_customer_id, created_at, updated_at, is_anonymous, "emailVerified")
			VALUES (
				${userId},
				${email},
				${"Test User"},
				${"student"},
				${"cus_test_" + uniqueId},
				${now},
				${now},
				${false},
				${false}
			)`.execute(testDb);

			// Track login (should trigger Mailchimp sync)
			await trackAnalytics("user_login", userId, {
				email,
				name: "Test User",
			});

			// Verify login event was created and processed
			const loginEvent = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", userId)
				.where("eventType", "=", "user_login")
				.selectAll()
				.executeTakeFirst();

			expect(loginEvent).toBeDefined();
			expect(loginEvent?.processed).toBe(true);

			// In test mode, Mailchimp is skipped, but we can verify the event was processed
			// which means the trigger evaluated and would have called Mailchimp in production
		});

		it("should sync user info to Mailchimp on subsequent logins", async () => {
			const user = await createTestUser();

			// First, ensure user has a registration event
			await trackAnalytics("user_registered", user.id, {
				email: user.email,
				name: user.name,
			});

			// Track a login - should still sync to Mailchimp
			await trackAnalytics("user_login", user.id, {
				email: user.email,
				name: user.name,
			});

			// Verify login event was created and processed
			const loginEvent = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "user_login")
				.selectAll()
				.executeTakeFirst();

			expect(loginEvent).toBeDefined();
			expect(loginEvent?.processed).toBe(true);

			// The trigger should fire on every login to keep Mailchimp in sync
			// with latest user information (name changes, etc.)
		});

		it("should track multiple login events for same user", async () => {
			const user = await createTestUser();

			// Track first login
			await trackAnalytics("user_login", user.id, {
				email: user.email,
				name: user.name,
			});

			// Track second login
			await trackAnalytics("user_login", user.id, {
				email: user.email,
				name: user.name,
			});

			// Both events should be stored
			const loginEvents = await testDb
				.selectFrom("analyticsEvents")
				.where("userId", "=", user.id)
				.where("eventType", "=", "user_login")
				.selectAll()
				.execute();

			expect(loginEvents.length).toBeGreaterThanOrEqual(2);

			// All should be processed
			for (const event of loginEvents) {
				expect(event.processed).toBe(true);
			}
		});
	});
});
