import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getExistingFlashcards } from "../../../src/lib/openai/getFlashcards";
import {
	createTestChapter,
	createTestFlashcard,
	createTestTitle,
	createTestUser,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";

describe("OpenAI/Latitude Integration - Flashcards", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("getExistingFlashcards", () => {
		it("should return chapter info and flashcards for authenticated user", async () => {
			const { getSession } = await import("../../../src/lib/auth");
			const user = await createTestUser();
			const title = await createTestTitle({ name: "Test Course" });
			const chapter = await createTestChapter(title.id, {
				name: "Test Chapter",
			});
			await createTestFlashcard(chapter.id, user.id, {
				front: "Test Question",
				back: "Test Answer",
			});
			vi.mocked(getSession).mockResolvedValue({
				userId: user.id,
				id: "session-id",
				name: user.name,
				email: user.email,
				role: user.role,
				stripeCustomerId: user.stripeCustomerId,
			});

			const result = await getExistingFlashcards(chapter.id);

			expect(result.chapter).toEqual({
				id: chapter.id,
				name: "Test Chapter",
				titleName: "Test Course",
			});
			expect(result.flashcards).toHaveLength(1);
			expect(result.flashcards[0]).toMatchObject({
				front: "Test Question",
				back: "Test Answer",
			});
		});

		it("should use provided userId when specified", async () => {
			const { getSession } = await import("../../../src/lib/auth");
			const uniqueId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
			const sessionUser = await createTestUser({
				email: `session-${uniqueId}@example.com`,
			});
			const targetUser = await createTestUser({
				email: `target-${uniqueId}@example.com`,
			});
			const title = await createTestTitle({ name: "Test Course" });
			const chapter = await createTestChapter(title.id, {
				name: "Test Chapter",
			});
			await createTestFlashcard(chapter.id, targetUser.id, {
				front: "Target User Question",
				back: "Target User Answer",
			});
			vi.mocked(getSession).mockResolvedValue({
				userId: sessionUser.id,
				id: "session-id",
				name: sessionUser.name,
				email: sessionUser.email,
				role: sessionUser.role,
				stripeCustomerId: sessionUser.stripeCustomerId,
			});

			const result = await getExistingFlashcards(chapter.id, targetUser.id);

			expect(result.flashcards).toHaveLength(1);
			expect(result.flashcards[0].front).toBe("Target User Question");
		});

		it("should throw error when no session is found", async () => {
			const { getSession } = await import("../../../src/lib/auth");
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			vi.mocked(getSession).mockResolvedValue(null);

			await expect(getExistingFlashcards(chapter.id)).rejects.toThrow(
				"Cannot get flashcards: No session found",
			);
		});

		it("should return null chapter when chapter does not exist", async () => {
			// Arrange
			const { getSession } = await import("../../../src/lib/auth");
			const { notifyBugsnag } = await import("../../../postgres/utils");
			const user = await createTestUser();

			vi.mocked(getSession).mockResolvedValue({
				userId: user.id,
				id: "session-id",
				name: user.name,
				email: user.email,
				role: user.role,
				stripeCustomerId: user.stripeCustomerId,
			});

			const result = await getExistingFlashcards(999999); // Non-existent chapter ID

			expect(result).toEqual({
				chapter: null,
				flashcards: [],
			});
			expect(notifyBugsnag).toHaveBeenCalledWith(
				"cannot get flashcards: No chapter found",
			);
		});

		it("should return empty flashcards array when no flashcards exist", async () => {
			const { getSession } = await import("../../../src/lib/auth");
			const user = await createTestUser();
			const title = await createTestTitle({ name: "Test Course" });
			const chapter = await createTestChapter(title.id, {
				name: "Test Chapter",
			});
			vi.mocked(getSession).mockResolvedValue({
				userId: user.id,
				id: "session-id",
				name: user.name,
				email: user.email,
				role: user.role,
				stripeCustomerId: user.stripeCustomerId,
			});

			const result = await getExistingFlashcards(chapter.id);

			expect(result.chapter).toBeDefined();
			expect(result.flashcards).toHaveLength(0);
		});
	});
});
