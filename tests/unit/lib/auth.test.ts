import dayjs from "dayjs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	deleteUserData,
	isRateLimited,
	toUser,
	transferAnonymousUserData,
} from "../../../src/lib/auth";
import {
	createTestAnswer,
	createTestChapter,
	createTestChapterAssessment,
	createTestEvaluation,
	createTestFlashcard,
	createTestLearningObjective,
	createTestQuestion,
	createTestSubscription,
	createTestTitle,
	createTestTitlePurchase,
	createTestUser,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { testDb } from "../../db/test-db";

// Mock the auth module to avoid actual authentication setup
vi.mock("../../../src/lib/auth", async () => {
	const actual = await vi.importActual("../../../src/lib/auth");
	return {
		...actual,
		auth: {
			api: {
				getSession: vi.fn(),
			},
		},
	};
});

describe("Auth Utilities", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	const createMockSession = (overrides: any = {}) => ({
		session: {
			id: "session-123",
			userId: "user-456",
			expiresAt: new Date(),
			createdAt: new Date(),
			updatedAt: new Date(),
			token: "token-123",
			ipAddress: "127.0.0.1",
			userAgent: "test-agent",
			...overrides.session,
		},
		user: {
			id: "user-456",
			name: "John Doe",
			email: "john@example.com",
			stripe_customer_id: "cus_stripe123",
			role: "student",
			...overrides.user,
		},
	});

	describe("toUser", () => {
		it("should return null when session is null", () => {
			const result = toUser(null);
			expect(result).toBeNull();
		});

		it("should return null when session is undefined", () => {
			const result = toUser(undefined as any);
			expect(result).toBeNull();
		});

		it("should transform session data to user object", () => {
			const mockSession = createMockSession();
			const result = toUser(mockSession);

			expect(result).toEqual({
				id: "session-123",
				userId: "user-456",
				name: "John Doe",
				email: "john@example.com",
				stripeCustomerId: "cus_stripe123",
				role: "student",
			});
		});

		it("should handle session with null user fields", () => {
			const mockSession = createMockSession({
				user: {
					name: null,
					stripe_customer_id: null,
				},
			});

			const result = toUser(mockSession);

			expect(result).toEqual({
				id: "session-123",
				userId: "user-456",
				name: null,
				email: "john@example.com",
				stripeCustomerId: null,
				role: "student",
			});
		});

		it("should handle admin role", () => {
			const mockSession = createMockSession({
				user: {
					name: "Admin User",
					email: "admin@example.com",
					stripe_customer_id: "cus_admin123",
					role: "admin",
				},
			});

			const result = toUser(mockSession);

			expect(result).toEqual({
				id: "session-123",
				userId: "user-456",
				name: "Admin User",
				email: "admin@example.com",
				stripeCustomerId: "cus_admin123",
				role: "admin",
			});
		});

		it("should handle session with missing optional fields", () => {
			const mockSession = createMockSession({
				user: {
					name: undefined,
					stripe_customer_id: undefined,
				},
			});

			const result = toUser(mockSession);

			expect(result).toEqual({
				id: "session-123",
				userId: "user-456",
				name: undefined,
				email: "john@example.com",
				stripeCustomerId: undefined,
				role: "student",
			});
		});

		it("should preserve all user data types correctly", () => {
			const mockSession = createMockSession({
				user: {
					name: "Test User",
					email: "test@example.com",
					stripe_customer_id: "cus_test123",
					role: "student",
				},
			});

			const result = toUser(mockSession);

			expect(typeof result?.id).toBe("string");
			expect(typeof result?.userId).toBe("string");
			expect(typeof result?.name).toBe("string");
			expect(typeof result?.email).toBe("string");
			expect(typeof result?.stripeCustomerId).toBe("string");
			expect(typeof result?.role).toBe("string");
		});
	});
});

describe("Auth Application Logic", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("isRateLimited", () => {
		it("should return false when < 5 requests in last 5 minutes", async () => {
			const email = `test-${Date.now()}@example.com`;

			// Create 4 requests within the window
			for (let i = 0; i < 4; i++) {
				await testDb
					.insertInto("magicLinkRequests")
					.values({
						email,
						ipAddress: "127.0.0.1",
						createdAt: dayjs().subtract(i, "minute").toDate(),
					})
					.execute();
			}

			const result = await isRateLimited(email);
			expect(result).toBe(false);
		});

		it("should return true when >= 5 requests in last 5 minutes", async () => {
			const email = `test-${Date.now()}@example.com`;

			// Create exactly 5 requests within the window
			for (let i = 0; i < 5; i++) {
				await testDb
					.insertInto("magicLinkRequests")
					.values({
						email,
						ipAddress: "127.0.0.1",
						createdAt: dayjs().subtract(i, "minute").toDate(),
					})
					.execute();
			}

			const result = await isRateLimited(email);
			expect(result).toBe(true);
		});

		it("should exclude requests outside the 5-minute window", async () => {
			const email = `test-${Date.now()}@example.com`;

			// Create 3 old requests (> 5 minutes ago)
			for (let i = 0; i < 3; i++) {
				await testDb
					.insertInto("magicLinkRequests")
					.values({
						email,
						ipAddress: "127.0.0.1",
						createdAt: dayjs().subtract(i + 6, "minute").toDate(),
					})
					.execute();
			}

			// Create 2 recent requests (< 5 minutes ago)
			for (let i = 0; i < 2; i++) {
				await testDb
					.insertInto("magicLinkRequests")
					.values({
						email,
						ipAddress: "127.0.0.1",
						createdAt: dayjs().subtract(i, "minute").toDate(),
					})
					.execute();
			}

			const result = await isRateLimited(email);
			expect(result).toBe(false);
		});

		it("should apply rate limiting per email", async () => {
			const email1 = `test1-${Date.now()}@example.com`;
			const email2 = `test2-${Date.now()}@example.com`;

			// Create 5 requests for email1
			for (let i = 0; i < 5; i++) {
				await testDb
					.insertInto("magicLinkRequests")
					.values({
						email: email1,
						ipAddress: "127.0.0.1",
						createdAt: dayjs().subtract(i, "minute").toDate(),
					})
					.execute();
			}

			// Create 1 request for email2
			await testDb
				.insertInto("magicLinkRequests")
				.values({
					email: email2,
					ipAddress: "127.0.0.1",
					createdAt: dayjs().toDate(),
				})
				.execute();

			expect(await isRateLimited(email1)).toBe(true);
			expect(await isRateLimited(email2)).toBe(false);
		});
	});

	describe("transferAnonymousUserData", () => {
		it("should transfer all user data from anonymous to real user", async () => {
			const anonymousUser = await createTestUser({ isAnonymous: true });
			const realUser = await createTestUser({ isAnonymous: false });

			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(anonymousUser.id, lo.id);
			const question = await createTestQuestion(evaluation.id);

			// Create data for anonymous user
			await createTestAnswer(question.id, anonymousUser.id, {
				selectedOption: 0,
				isCorrect: true,
			});
			await createTestEvaluation(anonymousUser.id, lo.id);
			await createTestChapterAssessment(chapter.id, anonymousUser.id);
			await createTestFlashcard(chapter.id, anonymousUser.id);
			await createTestSubscription(anonymousUser.id);
			await createTestTitlePurchase(anonymousUser.id, title.id);

			// Call the actual function
			await transferAnonymousUserData(anonymousUser.id, realUser.id);

			// Verify all data was transferred
			const [
				answers,
				evaluations,
				assessments,
				flashcards,
				subscriptions,
				purchases,
			] = await Promise.all([
				testDb
					.selectFrom("answers")
					.selectAll()
					.where("userId", "=", realUser.id)
					.execute(),
				testDb
					.selectFrom("evaluations")
					.selectAll()
					.where("userId", "=", realUser.id)
					.execute(),
				testDb
					.selectFrom("chapterAssessments")
					.selectAll()
					.where("userId", "=", realUser.id)
					.execute(),
				testDb
					.selectFrom("flashcards")
					.selectAll()
					.where("userId", "=", realUser.id)
					.execute(),
				testDb
					.selectFrom("subscriptions")
					.selectAll()
					.where("userId", "=", realUser.id)
					.execute(),
				testDb
					.selectFrom("titlePurchases")
					.selectAll()
					.where("userId", "=", realUser.id)
					.execute(),
			]);

			expect(answers.length).toBeGreaterThan(0);
			expect(evaluations.length).toBe(2); // 2 evaluations created
			expect(assessments.length).toBe(1);
			expect(flashcards.length).toBe(1);
			expect(subscriptions.length).toBe(1);
			expect(purchases.length).toBe(1);

			// Verify nothing left for anonymous user
			const anonData = await Promise.all([
				testDb
					.selectFrom("answers")
					.selectAll()
					.where("userId", "=", anonymousUser.id)
					.execute(),
				testDb
					.selectFrom("chapterAssessments")
					.selectAll()
					.where("userId", "=", anonymousUser.id)
					.execute(),
				testDb
					.selectFrom("flashcards")
					.selectAll()
					.where("userId", "=", anonymousUser.id)
					.execute(),
			]);

			expect(anonData.every((arr) => arr.length === 0)).toBe(true);
		});
	});

	describe("deleteUserData", () => {
		it("should delete all user data in cascade", async () => {
			const user = await createTestUser();

			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);
			const evaluation = await createTestEvaluation(user.id, lo.id);
			const question = await createTestQuestion(evaluation.id);

			// Create all types of data
			await createTestAnswer(question.id, user.id, {
				selectedOption: 0,
				isCorrect: true,
			});
			await createTestChapterAssessment(chapter.id, user.id);
			await createTestFlashcard(chapter.id, user.id);
			await createTestSubscription(user.id);
			await createTestTitlePurchase(user.id, title.id);

			// Call the actual function
			await deleteUserData(user.id);

			// Verify all data was deleted
			const [
				answers,
				questions,
				evaluations,
				assessments,
				flashcards,
				subscriptions,
				purchases,
			] = await Promise.all([
				testDb
					.selectFrom("answers")
					.selectAll()
					.where("userId", "=", user.id)
					.execute(),
				testDb
					.selectFrom("questions")
					.selectAll()
					.where("evalId", "=", evaluation.id)
					.execute(),
				testDb
					.selectFrom("evaluations")
					.selectAll()
					.where("userId", "=", user.id)
					.execute(),
				testDb
					.selectFrom("chapterAssessments")
					.selectAll()
					.where("userId", "=", user.id)
					.execute(),
				testDb
					.selectFrom("flashcards")
					.selectAll()
					.where("userId", "=", user.id)
					.execute(),
				testDb
					.selectFrom("subscriptions")
					.selectAll()
					.where("userId", "=", user.id)
					.execute(),
				testDb
					.selectFrom("titlePurchases")
					.selectAll()
					.where("userId", "=", user.id)
					.execute(),
			]);

			expect(answers).toHaveLength(0);
			expect(questions).toHaveLength(0);
			expect(evaluations).toHaveLength(0);
			expect(assessments).toHaveLength(0);
			expect(flashcards).toHaveLength(0);
			expect(subscriptions).toHaveLength(0);
			expect(purchases).toHaveLength(0);
		});

		it("should not delete other users' data", async () => {
			const user1 = await createTestUser();
			const user2 = await createTestUser();

			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);

			await createTestFlashcard(chapter.id, user1.id);
			await createTestFlashcard(chapter.id, user2.id);

			// Delete user1's data only
			await deleteUserData(user1.id);

			const user1Flashcards = await testDb
				.selectFrom("flashcards")
				.selectAll()
				.where("userId", "=", user1.id)
				.execute();

			const user2Flashcards = await testDb
				.selectFrom("flashcards")
				.selectAll()
				.where("userId", "=", user2.id)
				.execute();

			expect(user1Flashcards).toHaveLength(0);
			expect(user2Flashcards).toHaveLength(1);
		});
	});
});
