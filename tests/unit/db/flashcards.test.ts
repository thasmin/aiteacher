import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	getDBFlashcards,
	updateDBFlashcards,
} from "../../../src/lib/db/flashcards";
import {
	createTestChapter,
	createTestFlashcard,
	createTestTitle,
	createTestUser,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";

describe("Database - Flashcards", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("getDBFlashcards", () => {
		it("should return flashcards for a specific chapter and user", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const flashcard1 = await createTestFlashcard(chapter.id, user.id, {
				front: "Question 1",
				back: "Answer 1",
			});
			const flashcard2 = await createTestFlashcard(chapter.id, user.id, {
				front: "Question 2",
				back: "Answer 2",
			});

			const result = await getDBFlashcards(chapter.id, user.id);

			expect(result).toHaveLength(2);
			expect(result[0]).toMatchObject({
				flashcardId: flashcard1.id,
				chapterId: chapter.id,
				front: "Question 1",
				back: "Answer 1",
			});
			expect(result[1]).toMatchObject({
				flashcardId: flashcard2.id,
				chapterId: chapter.id,
				front: "Question 2",
				back: "Answer 2",
			});
		});

		it("should return global flashcards (userId is null) along with user-specific ones", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const userFlashcard = await createTestFlashcard(chapter.id, user.id, {
				front: "User Question",
				back: "User Answer",
			});
			const globalFlashcard = await createTestFlashcard(chapter.id, undefined, {
				front: "Global Question",
				back: "Global Answer",
			});

			const result = await getDBFlashcards(chapter.id, user.id);

			expect(result).toHaveLength(2);
			const userCard = result.find((f) => f.flashcardId === userFlashcard.id);
			const globalCard = result.find(
				(f) => f.flashcardId === globalFlashcard.id,
			);
			expect(userCard).toBeDefined();
			expect(globalCard).toBeDefined();
			expect(userCard?.front).toBe("User Question");
			expect(globalCard?.front).toBe("Global Question");
		});

		it("should return empty array when no flashcards exist for chapter", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			const result = await getDBFlashcards(chapter.id, user.id);

			expect(result).toHaveLength(0);
		});

		it("should not return flashcards from other chapters", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter1 = await createTestChapter(title.id, { num: 1 });
			const chapter2 = await createTestChapter(title.id, { num: 2 });
			await createTestFlashcard(chapter1.id, user.id, {
				front: "Chapter 1 Question",
				back: "Chapter 1 Answer",
			});
			await createTestFlashcard(chapter2.id, user.id, {
				front: "Chapter 2 Question",
				back: "Chapter 2 Answer",
			});

			const result = await getDBFlashcards(chapter1.id, user.id);

			expect(result).toHaveLength(1);
			expect(result[0].front).toBe("Chapter 1 Question");
		});
	});

	describe("updateDBFlashcards", () => {
		it("should create new flashcards when none exist", async () => {
			const { getSession } = await import("../../../src/lib/auth");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			vi.mocked(getSession).mockResolvedValue({
				userId: user.id,
				id: "session-id",
				name: user.name,
				email: user.email,
				role: user.role,
				stripeCustomerId: user.stripeCustomerId,
			});
			const flashcardsData = [
				{ front: "New Question 1", back: "New Answer 1" },
				{ front: "New Question 2", back: "New Answer 2" },
			];

			await updateDBFlashcards(chapter.id, flashcardsData);

			const result = await getDBFlashcards(chapter.id, user.id);
			expect(result).toHaveLength(2);
			expect(result[0].front).toBe("New Question 1");
			expect(result[1].front).toBe("New Question 2");
		});

		it("should replace existing user flashcards", async () => {
			const { getSession } = await import("../../../src/lib/auth");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			vi.mocked(getSession).mockResolvedValue({
				userId: user.id,
				id: "session-id",
				name: user.name,
				email: user.email,
				role: user.role,
				stripeCustomerId: user.stripeCustomerId,
			});
			await createTestFlashcard(chapter.id, user.id, {
				front: "Old Question 1",
				back: "Old Answer 1",
			});
			await createTestFlashcard(chapter.id, user.id, {
				front: "Old Question 2",
				back: "Old Answer 2",
			});
			const newFlashcardsData = [
				{ front: "Updated Question 1", back: "Updated Answer 1" },
				{ front: "Updated Question 2", back: "Updated Answer 2" },
				{ front: "New Question 3", back: "New Answer 3" },
			];

			await updateDBFlashcards(chapter.id, newFlashcardsData);

			const result = await getDBFlashcards(chapter.id, user.id);
			expect(result).toHaveLength(3);
			expect(result.map((f) => f.front)).toEqual([
				"Updated Question 1",
				"Updated Question 2",
				"New Question 3",
			]);
		});

		it("should not affect global flashcards when updating user flashcards", async () => {
			const { getSession } = await import("../../../src/lib/auth");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			vi.mocked(getSession).mockResolvedValue({
				userId: user.id,
				id: "session-id",
				name: user.name,
				email: user.email,
				role: user.role,
				stripeCustomerId: user.stripeCustomerId,
			});
			const globalFlashcard = await createTestFlashcard(chapter.id, undefined, {
				front: "Global Question",
				back: "Global Answer",
			});
			await createTestFlashcard(chapter.id, user.id, {
				front: "User Question",
				back: "User Answer",
			});
			const newFlashcardsData = [
				{ front: "Updated User Question", back: "Updated User Answer" },
			];

			await updateDBFlashcards(chapter.id, newFlashcardsData);

			const result = await getDBFlashcards(chapter.id, user.id);
			expect(result).toHaveLength(2);
			const globalCard = result.find(
				(f) => f.flashcardId === globalFlashcard.id,
			);
			const userCard = result.find((f) => f.front === "Updated User Question");
			expect(globalCard).toBeDefined();
			expect(userCard).toBeDefined();
			expect(globalCard?.front).toBe("Global Question");
		});

		it("should handle empty flashcards array by deleting existing user flashcards", async () => {
			const { getSession } = await import("../../../src/lib/auth");
			const user = await createTestUser();
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			vi.mocked(getSession).mockResolvedValue({
				userId: user.id,
				id: "session-id",
				name: user.name,
				email: user.email,
				role: user.role,
				stripeCustomerId: user.stripeCustomerId,
			});
			await createTestFlashcard(chapter.id, user.id, {
				front: "Question to delete",
				back: "Answer to delete",
			});

			await updateDBFlashcards(chapter.id, []);

			const result = await getDBFlashcards(chapter.id, user.id);
			expect(result).toHaveLength(0);
		});

		it("should return early when no session is found", async () => {
			const { getSession } = await import("../../../src/lib/auth");
			const { notifyBugsnag } = await import("../../../postgres/utils");
			vi.mocked(getSession).mockResolvedValue(null);
			const flashcardsData = [{ front: "Question", back: "Answer" }];

			const result = await updateDBFlashcards(1, flashcardsData);

			expect(result).toEqual({ chapter: null, flashcards: [] });
			expect(notifyBugsnag).toHaveBeenCalledWith(
				"cannot get flashcards: No session found",
			);
		});

		it("should use provided userId when specified", async () => {
			const { getSession } = await import("../../../src/lib/auth");
			const uniqueId = `${Date.now()}-${Math.random().toString(36).substring(2, 11)}`;
			const sessionUser = await createTestUser({
				email: `session-${uniqueId}@example.com`,
			});
			const targetUser = await createTestUser({
				email: `target-${uniqueId}@example.com`,
			});
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			vi.mocked(getSession).mockResolvedValue({
				userId: sessionUser.id,
				id: "session-id",
				name: sessionUser.name,
				email: sessionUser.email,
				role: sessionUser.role,
				stripeCustomerId: sessionUser.stripeCustomerId,
			});
			const flashcardsData = [
				{ front: "Target User Question", back: "Target User Answer" },
			];

			await updateDBFlashcards(chapter.id, flashcardsData, targetUser.id);

			const result = await getDBFlashcards(chapter.id, targetUser.id);
			expect(result).toHaveLength(1);
			expect(result[0].front).toBe("Target User Question");
			const sessionUserResult = await getDBFlashcards(
				chapter.id,
				sessionUser.id,
			);
			expect(sessionUserResult).toHaveLength(0);
		});
	});
});
