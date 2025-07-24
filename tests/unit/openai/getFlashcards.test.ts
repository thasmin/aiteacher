import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	generateFlashcards,
	getExistingFlashcards,
} from "../../../src/lib/openai/getFlashcards";
import {
	createTestChapter,
	createTestFlashcard,
	createTestTitle,
	createTestUser,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { mockLatitudeError, mockLatitudeSuccess } from "../../mocks/latitude";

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

	describe("generateFlashcards", () => {
		it("should generate flashcards using Latitude API and save to database", async () => {
			const { latitude } = await import("../../../src/lib/openai/common");
			const title = await createTestTitle({ name: "JavaScript Fundamentals" });
			const chapter = await createTestChapter(title.id, {
				name: "Variables and Data Types",
			});
			const mockFlashcards = [
				{
					front: "What is a variable?",
					back: "A container for storing data values",
				},
				{
					front: "What are the primitive data types in JavaScript?",
					back: "string, number, boolean, undefined, null, symbol, bigint",
				},
			];
			mockLatitudeSuccess({
				response: {
					streamType: "object",
					object: { flashcards: mockFlashcards },
				},
			});

			const result = await generateFlashcards(chapter.id);

			expect(latitude.prompts.run).toHaveBeenCalledWith("get-flashcards", {
				parameters: {
					titleName: "JavaScript Fundamentals",
					chapterName: "Variables and Data Types",
				},
			});
			expect(result.chapter).toEqual({
				id: chapter.id,
				name: "Variables and Data Types",
				titleName: "JavaScript Fundamentals",
			});
			expect(result.flashcards).toEqual(mockFlashcards);
		});

		it("should use provided userId when generating flashcards", async () => {
			const { getSession } = await import("../../../src/lib/auth");
			const user = await createTestUser();
			const title = await createTestTitle({ name: "Test Course" });
			const chapter = await createTestChapter(title.id, {
				name: "Test Chapter",
			});
			const mockFlashcards = [{ front: "Question 1", back: "Answer 1" }];
			mockLatitudeSuccess({
				response: {
					streamType: "object",
					object: { flashcards: mockFlashcards },
				},
			});
			vi.mocked(getSession).mockResolvedValue({
				userId: user.id,
				id: "session-id",
				name: user.name,
				email: user.email,
				role: user.role,
				stripeCustomerId: user.stripeCustomerId,
			});

			const result = await generateFlashcards(chapter.id, user.id);

			expect(result.flashcards).toEqual(mockFlashcards);
			const { getExistingFlashcards } = await import(
				"../../../src/lib/openai/getFlashcards"
			);
			const savedFlashcards = await getExistingFlashcards(chapter.id, user.id);
			expect(savedFlashcards.flashcards).toHaveLength(1);
			expect(savedFlashcards.flashcards[0].front).toBe("Question 1");
		});

		it("should throw error when chapter does not exist", async () => {
			await expect(generateFlashcards(999999)).rejects.toThrow(
				"Cannot generate flashcards: No chapter found",
			);
		});

		it("should throw error when Latitude API returns no response", async () => {
			const { latitude } = await import("../../../src/lib/openai/common");
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			vi.mocked(latitude.prompts.run).mockResolvedValue(undefined);

			await expect(generateFlashcards(chapter.id)).rejects.toThrow(
				"generateFlashcards: No response from Latitude",
			);
		});

		it("should handle Latitude API errors gracefully", async () => {
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			mockLatitudeError(new Error("API rate limit exceeded"));

			await expect(generateFlashcards(chapter.id)).rejects.toThrow();
		});

		it("should generate flashcards with proper structure", async () => {
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			const mockFlashcards = [
				{
					front: "What is a React component?",
					back: "A reusable piece of UI that can accept props and return JSX",
				},
				{
					front: "How do you pass data to a component?",
					back: "Through props (properties)",
				},
			];

			mockLatitudeSuccess({
				response: {
					streamType: "object",
					object: { flashcards: mockFlashcards },
				},
			});

			const result = await generateFlashcards(chapter.id);

			expect(result.flashcards).toHaveLength(2);
			result.flashcards.forEach((flashcard) => {
				expect(flashcard).toHaveProperty("front");
				expect(flashcard).toHaveProperty("back");
				expect(typeof flashcard.front).toBe("string");
				expect(typeof flashcard.back).toBe("string");
				expect(flashcard.front.length).toBeGreaterThan(0);
				expect(flashcard.back.length).toBeGreaterThan(0);
			});
		});
	});
});
