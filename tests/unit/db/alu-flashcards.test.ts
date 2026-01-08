import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	getAluFlashcards,
	updateAluFlashcards,
} from "../../../src/lib/db/flashcards";
import {
	createTestAlu,
	createTestAluFlashcard,
	createTestTitle,
	createTestUser,
	createTestZone,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";

describe("Database - ALU Flashcards", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("getAluFlashcards", () => {
		it("should return flashcards for a specific ALU and user", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const flashcard1 = await createTestAluFlashcard(alu.id, user.id, {
				front: "ALU Question 1",
				back: "ALU Answer 1",
			});
			const flashcard2 = await createTestAluFlashcard(alu.id, user.id, {
				front: "ALU Question 2",
				back: "ALU Answer 2",
			});

			const result = await getAluFlashcards(alu.id, user.id);

			expect(result).toHaveLength(2);
			expect(result[0]).toMatchObject({
				flashcardId: flashcard1.id,
				aluId: alu.id,
				front: "ALU Question 1",
				back: "ALU Answer 1",
			});
			expect(result[1]).toMatchObject({
				flashcardId: flashcard2.id,
				aluId: alu.id,
				front: "ALU Question 2",
				back: "ALU Answer 2",
			});
		});

		it("should return global flashcards (userId is null) along with user-specific ones", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const userFlashcard = await createTestAluFlashcard(alu.id, user.id, {
				front: "User ALU Question",
				back: "User ALU Answer",
			});
			const globalFlashcard = await createTestAluFlashcard(alu.id, undefined, {
				front: "Global ALU Question",
				back: "Global ALU Answer",
			});

			const result = await getAluFlashcards(alu.id, user.id);

			expect(result).toHaveLength(2);
			const userCard = result.find((f) => f.flashcardId === userFlashcard.id);
			const globalCard = result.find(
				(f) => f.flashcardId === globalFlashcard.id,
			);
			expect(userCard).toBeDefined();
			expect(globalCard).toBeDefined();
			expect(userCard?.front).toBe("User ALU Question");
			expect(globalCard?.front).toBe("Global ALU Question");
		});

		it("should return empty array when no flashcards exist for ALU", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);

			const result = await getAluFlashcards(alu.id, user.id);

			expect(result).toHaveLength(0);
		});

		it("should not return flashcards from other ALUs", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu1 = await createTestAlu(zone.id, { num: 1 });
			const alu2 = await createTestAlu(zone.id, { num: 2 });
			await createTestAluFlashcard(alu1.id, user.id, {
				front: "ALU 1 Question",
				back: "ALU 1 Answer",
			});
			await createTestAluFlashcard(alu2.id, user.id, {
				front: "ALU 2 Question",
				back: "ALU 2 Answer",
			});

			const result = await getAluFlashcards(alu1.id, user.id);

			expect(result).toHaveLength(1);
			expect(result[0].front).toBe("ALU 1 Question");
		});

		it("should not return flashcards from other users", async () => {
			const user1 = await createTestUser();
			const user2 = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			await createTestAluFlashcard(alu.id, user1.id, {
				front: "User 1 Question",
				back: "User 1 Answer",
			});
			await createTestAluFlashcard(alu.id, user2.id, {
				front: "User 2 Question",
				back: "User 2 Answer",
			});

			const result = await getAluFlashcards(alu.id, user1.id);

			expect(result).toHaveLength(1);
			expect(result[0].front).toBe("User 1 Question");
		});

		it("should return justification field", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			await createTestAluFlashcard(alu.id, user.id, {
				front: "Question",
				back: "Answer",
				justification: "This is the justification",
			});

			const result = await getAluFlashcards(alu.id, user.id);

			expect(result).toHaveLength(1);
			expect(result[0].justification).toBe("This is the justification");
		});
	});

	describe("updateAluFlashcards", () => {
		it("should create new flashcards when none exist", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const flashcardsData = [
				{ front: "New ALU Question 1", back: "New ALU Answer 1" },
				{ front: "New ALU Question 2", back: "New ALU Answer 2" },
			];

			await updateAluFlashcards(alu.id, flashcardsData, user.id);

			const result = await getAluFlashcards(alu.id, user.id);
			expect(result).toHaveLength(2);
			expect(result[0].front).toBe("New ALU Question 1");
			expect(result[1].front).toBe("New ALU Question 2");
		});

		it("should replace existing user flashcards", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			await createTestAluFlashcard(alu.id, user.id, {
				front: "Old Question 1",
				back: "Old Answer 1",
			});
			await createTestAluFlashcard(alu.id, user.id, {
				front: "Old Question 2",
				back: "Old Answer 2",
			});
			const newFlashcardsData = [
				{ front: "Updated Question 1", back: "Updated Answer 1" },
				{ front: "Updated Question 2", back: "Updated Answer 2" },
				{ front: "New Question 3", back: "New Answer 3" },
			];

			await updateAluFlashcards(alu.id, newFlashcardsData, user.id);

			const result = await getAluFlashcards(alu.id, user.id);
			expect(result).toHaveLength(3);
			expect(result.map((f) => f.front)).toEqual([
				"Updated Question 1",
				"Updated Question 2",
				"New Question 3",
			]);
		});

		it("should not affect global flashcards when updating user flashcards", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const globalFlashcard = await createTestAluFlashcard(alu.id, undefined, {
				front: "Global Question",
				back: "Global Answer",
			});
			await createTestAluFlashcard(alu.id, user.id, {
				front: "User Question",
				back: "User Answer",
			});
			const newFlashcardsData = [
				{ front: "Updated User Question", back: "Updated User Answer" },
			];

			await updateAluFlashcards(alu.id, newFlashcardsData, user.id);

			const result = await getAluFlashcards(alu.id, user.id);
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
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			await createTestAluFlashcard(alu.id, user.id, {
				front: "Question to delete",
				back: "Answer to delete",
			});

			await updateAluFlashcards(alu.id, [], user.id);

			const result = await getAluFlashcards(alu.id, user.id);
			expect(result).toHaveLength(0);
		});

		it("should not affect other users flashcards when updating", async () => {
			const user1 = await createTestUser();
			const user2 = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			await createTestAluFlashcard(alu.id, user1.id, {
				front: "User 1 Original",
				back: "User 1 Answer",
			});
			await createTestAluFlashcard(alu.id, user2.id, {
				front: "User 2 Original",
				back: "User 2 Answer",
			});

			await updateAluFlashcards(
				alu.id,
				[{ front: "User 1 Updated", back: "Updated Answer" }],
				user1.id,
			);

			const user1Result = await getAluFlashcards(alu.id, user1.id);
			const user2Result = await getAluFlashcards(alu.id, user2.id);
			expect(user1Result).toHaveLength(1);
			expect(user1Result[0].front).toBe("User 1 Updated");
			expect(user2Result).toHaveLength(1);
			expect(user2Result[0].front).toBe("User 2 Original");
		});

		it("should store justification when provided", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const flashcardsData = [
				{
					front: "Question with justification",
					back: "Answer",
					justification: "This is why this flashcard was created",
				},
			];

			await updateAluFlashcards(alu.id, flashcardsData, user.id);

			const result = await getAluFlashcards(alu.id, user.id);
			expect(result).toHaveLength(1);
			expect(result[0].justification).toBe(
				"This is why this flashcard was created",
			);
		});

		it("should set empty string for justification when not provided", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const flashcardsData = [
				{ front: "Question without justification", back: "Answer" },
			];

			await updateAluFlashcards(alu.id, flashcardsData, user.id);

			const result = await getAluFlashcards(alu.id, user.id);
			expect(result).toHaveLength(1);
			expect(result[0].justification).toBe("");
		});

		it("should set chapterId to null for ALU flashcards", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);
			const flashcardsData = [{ front: "Question", back: "Answer" }];

			await updateAluFlashcards(alu.id, flashcardsData, user.id);

			const result = await getAluFlashcards(alu.id, user.id);
			expect(result).toHaveLength(1);
			// The result should have aluId set, not chapterId
			expect(result[0].aluId).toBe(alu.id);
		});

		it("should not affect flashcards from other ALUs", async () => {
			const user = await createTestUser();
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu1 = await createTestAlu(zone.id, { num: 1 });
			const alu2 = await createTestAlu(zone.id, { num: 2 });
			await createTestAluFlashcard(alu1.id, user.id, {
				front: "ALU 1 Question",
				back: "ALU 1 Answer",
			});
			await createTestAluFlashcard(alu2.id, user.id, {
				front: "ALU 2 Question",
				back: "ALU 2 Answer",
			});

			await updateAluFlashcards(
				alu1.id,
				[{ front: "ALU 1 Updated", back: "Updated Answer" }],
				user.id,
			);

			const alu1Result = await getAluFlashcards(alu1.id, user.id);
			const alu2Result = await getAluFlashcards(alu2.id, user.id);
			expect(alu1Result).toHaveLength(1);
			expect(alu1Result[0].front).toBe("ALU 1 Updated");
			expect(alu2Result).toHaveLength(1);
			expect(alu2Result[0].front).toBe("ALU 2 Question");
		});
	});
});
