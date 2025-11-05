import dayjs from "dayjs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { adminRouter } from "../../../src/trpc/admin";
import {
	createTestChapter,
	createTestEvaluation,
	createTestLearningObjective,
	createTestSession,
	createTestTitle,
	createTestUser,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { testDb } from "../../db/test-db";
import { mockSession } from "./utils";

// Mock dependencies
vi.mock("../../../src/lib/openai/operations", () => ({
	default: {
		parse: {
			defaultContent: vi.fn(),
		},
	},
}));

vi.mock("../../../src/lib/mailchimp", () => ({
	subscribeToMailchimp: vi.fn(),
}));

describe("Admin tRPC Router", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("loadAllUsers query", () => {
		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = adminRouter.createCaller({});

			await expect(caller.loadAllUsers()).rejects.toThrow(
				/Admin access required/,
			);
		});

		it("should return all users for admin", async () => {
			const admin = await createTestUser({ role: "admin" });
			const student = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			const result = await caller.loadAllUsers();

			expect(result).toContainEqual(
				expect.objectContaining({
					id: admin.id,
					role: "admin",
				}),
			);
			expect(result).toContainEqual(
				expect.objectContaining({
					id: student.id,
					role: "student",
				}),
			);
		});

		it("should include all required fields", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			const result = await caller.loadAllUsers();

			const foundAdmin = result.find((u) => u.id === admin.id);
			expect(foundAdmin).toHaveProperty("id");
			expect(foundAdmin).toHaveProperty("name");
			expect(foundAdmin).toHaveProperty("email");
			expect(foundAdmin).toHaveProperty("role");
		});

		it("should return users ordered by name", async () => {
			const admin = await createTestUser({ role: "admin" });
			await createTestUser({ name: "Zebra User", role: "student" });
			await createTestUser({ name: "Apple User", role: "student" });
			const session = await createTestSession(admin);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			const result = await caller.loadAllUsers();

			const appleIndex = result.findIndex((u) => u.name === "Apple User");
			const zebbraIndex = result.findIndex((u) => u.name === "Zebra User");
			expect(appleIndex).toBeLessThan(zebbraIndex);
		});
	});

	describe("cleanAnonymousUsers mutation", () => {
		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = adminRouter.createCaller({});

			await expect(caller.cleanAnonymousUsers()).rejects.toThrow(
				/Admin access required/,
			);
		});

		it("should delete old anonymous users without assessments", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);

			// Create an old anonymous user
			const oldAnonUser = await createTestUser({
				isAnonymous: true,
				createdAt: dayjs().subtract(4, "days").toDate(),
			});

			// Create a new anonymous user
			const newAnonUser = await createTestUser({
				isAnonymous: true,
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			await caller.cleanAnonymousUsers();

			// Old user should be deleted
			const oldUserExists = await testDb
				.selectFrom("users")
				.selectAll()
				.where("id", "=", oldAnonUser.id)
				.executeTakeFirst();

			expect(oldUserExists).toBeUndefined();

			// New user should still exist
			const newUserExists = await testDb
				.selectFrom("users")
				.selectAll()
				.where("id", "=", newAnonUser.id)
				.executeTakeFirst();

			expect(newUserExists).toBeDefined();
		});

		it("should not delete anonymous users with completed evaluations", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			// Create an old anonymous user with an assessment
			const oldAnonUserWithAssessment = await createTestUser({
				isAnonymous: true,
				createdAt: dayjs().subtract(4, "days").toDate(),
			});
			// Also create one that will be deleted so the cleanup has users to delete
			await createTestUser({
				isAnonymous: true,
				createdAt: dayjs().subtract(4, "days").toDate(),
			});
			await createTestEvaluation(oldAnonUserWithAssessment.id, lo.id, {
				completedAt: new Date(),
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			await caller.cleanAnonymousUsers();

			// User with assessment should not be deleted
			const userExists = await testDb
				.selectFrom("users")
				.selectAll()
				.where("id", "=", oldAnonUserWithAssessment.id)
				.executeTakeFirst();

			expect(userExists).toBeDefined();
		});

		it("should not delete recent anonymous users", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);

			// Create a recent anonymous user
			const recentAnonUser = await createTestUser({
				isAnonymous: true,
				createdAt: dayjs().subtract(1, "day").toDate(),
			});
			// Also create one that will be deleted so the cleanup has users to delete
			await createTestUser({
				isAnonymous: true,
				createdAt: dayjs().subtract(4, "days").toDate(),
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			await caller.cleanAnonymousUsers();

			// Recent user should still exist
			const userExists = await testDb
				.selectFrom("users")
				.selectAll()
				.where("id", "=", recentAnonUser.id)
				.executeTakeFirst();

			expect(userExists).toBeDefined();
		});

		it("should not delete non-anonymous users", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);

			// Create an old non-anonymous user
			const oldRegularUser = await createTestUser({
				isAnonymous: false,
				createdAt: dayjs().subtract(4, "days").toDate(),
			});
			// Also create one that will be deleted so the cleanup has users to delete
			await createTestUser({
				isAnonymous: true,
				createdAt: dayjs().subtract(4, "days").toDate(),
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			await caller.cleanAnonymousUsers();

			// Regular user should not be deleted
			const userExists = await testDb
				.selectFrom("users")
				.selectAll()
				.where("id", "=", oldRegularUser.id)
				.executeTakeFirst();

			expect(userExists).toBeDefined();
		});
	});

	describe("updateUserRole mutation", () => {
		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = adminRouter.createCaller({});

			await expect(
				caller.updateUserRole({
					userId: "some-id",
					role: "admin",
				}),
			).rejects.toThrow(/Admin access required/);
		});

		it("should update user role to admin", async () => {
			const admin = await createTestUser({ role: "admin" });
			const student = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			const result = await caller.updateUserRole({
				userId: student.id,
				role: "admin",
			});

			expect(result).toEqual({ success: true });

			const updatedUser = await testDb
				.selectFrom("users")
				.selectAll()
				.where("id", "=", student.id)
				.executeTakeFirst();

			expect(updatedUser?.role).toBe("admin");
		});

		it("should update user role to student", async () => {
			const admin = await createTestUser({ role: "admin" });
			const anotherAdmin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			const result = await caller.updateUserRole({
				userId: anotherAdmin.id,
				role: "student",
			});

			expect(result).toEqual({ success: true });

			const updatedUser = await testDb
				.selectFrom("users")
				.selectAll()
				.where("id", "=", anotherAdmin.id)
				.executeTakeFirst();

			expect(updatedUser?.role).toBe("student");
		});
	});

	describe("loadChaptersWithLOs query", () => {
		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);
			const title = await createTestTitle();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = adminRouter.createCaller({});

			await expect(
				caller.loadChaptersWithLOs({ titleId: title.id }),
			).rejects.toThrow(/Admin access required/);
		});

		it("should return chapters with learning objectives", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			const result = await caller.loadChaptersWithLOs({ titleId: title.id });

			expect(result).toHaveLength(1);
			expect(result[0]).toEqual(
				expect.objectContaining({
					id: chapter.id,
					name: chapter.name,
					num: chapter.num,
					los: expect.any(Array),
				}),
			);
			expect(result[0].los).toContainEqual(
				expect.objectContaining({
					id: lo.id,
					name: lo.name,
					description: lo.description,
				}),
			);
		});

		it("should include defaultQuestionCount in learning objectives", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			await createTestLearningObjective(chapter.id);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			const result = await caller.loadChaptersWithLOs({ titleId: title.id });

			expect(result[0].los[0]).toHaveProperty("defaultQuestionCount");
			expect(typeof result[0].los[0].defaultQuestionCount).toBe("number");
		});

		it("should exclude deleted learning objectives", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const activeLO = await createTestLearningObjective(chapter.id);

			// Create a deleted LO
			const deletedLO = await createTestLearningObjective(chapter.id, {
				deleted: true,
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			const result = await caller.loadChaptersWithLOs({ titleId: title.id });

			const loIds = result[0].los.map((lo) => lo.id);
			expect(loIds).toContain(activeLO.id);
			expect(loIds).not.toContain(deletedLO.id);
		});

		it("should order chapters by num", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			await createTestChapter(title.id, { num: 3 });
			await createTestChapter(title.id, { num: 1 });
			await createTestChapter(title.id, { num: 2 });

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			const result = await caller.loadChaptersWithLOs({ titleId: title.id });

			expect(result[0].num).toBe(1);
			expect(result[1].num).toBe(2);
			expect(result[2].num).toBe(3);
		});
	});

	describe("generateDefaultContent mutation", () => {
		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = adminRouter.createCaller({});

			await expect(
				caller.generateDefaultContent({ loId: lo.id }),
			).rejects.toThrow(/Admin access required/);
		});

		it("should generate default content for learning objective", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const { default: operations } = await import(
				"../../../src/lib/openai/operations"
			);
			const mockOperations = vi.mocked(operations.parse.defaultContent);
			mockOperations.mockResolvedValue({
				lesson: "Generated lesson content",
				multipleChoiceQuestions: [
					{
						text: "Test question?",
						options: ["A", "B", "C", "D"],
						correctOption: 0,
					},
				],
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			const result = await caller.generateDefaultContent({ loId: lo.id });

			expect(result).toEqual({ success: true });

			// Verify lesson was updated
			const updatedLO = await testDb
				.selectFrom("learningObjectives")
				.selectAll()
				.where("id", "=", lo.id)
				.executeTakeFirst();

			expect(updatedLO?.defaultLesson).toBe("Generated lesson content");
		});

		it("should create default questions from generated content", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const { default: operations } = await import(
				"../../../src/lib/openai/operations"
			);
			const mockOperations = vi.mocked(operations.parse.defaultContent);
			mockOperations.mockResolvedValue({
				lesson: "Generated lesson",
				multipleChoiceQuestions: [
					{
						text: "Question 1?",
						options: ["A", "B", "C", "D"],
						correctOption: 1,
					},
					{
						text: "Question 2?",
						options: ["X", "Y", "Z"],
						correctOption: 2,
					},
				],
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			await caller.generateDefaultContent({ loId: lo.id });

			// Verify questions were created
			const questions = await testDb
				.selectFrom("questions")
				.selectAll()
				.where("loId", "=", lo.id)
				.orderBy("id", "asc")
				.execute();

			expect(questions).toHaveLength(2);
			expect(questions[0].text).toBe("Question 1?");
			expect(questions[1].text).toBe("Question 2?");
		});
	});

	describe("getDefaultContent query", () => {
		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = adminRouter.createCaller({});

			await expect(caller.getDefaultContent({ loId: lo.id })).rejects.toThrow(
				/Admin access required/,
			);
		});

		it("should return default content for learning objective", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id, {
				defaultLesson: "Test lesson content",
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			const result = await caller.getDefaultContent({ loId: lo.id });

			expect(result).toEqual(
				expect.objectContaining({
					loName: lo.name,
					defaultLesson: "Test lesson content",
					questions: expect.any(Array),
				}),
			);
		});

		it("should return empty questions array when no content generated", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id, {
				defaultLesson: "Some lesson",
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			const result = await caller.getDefaultContent({ loId: lo.id });

			expect(result.questions).toHaveLength(0);
			expect(Array.isArray(result.questions)).toBe(true);
		});
	});

	describe("subscribeUserToMailchimp mutation", () => {
		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = adminRouter.createCaller({});

			await expect(
				caller.subscribeUserToMailchimp({ userId: user.id }),
			).rejects.toThrow(/Admin access required/);
		});

		it("should subscribe user to mailchimp", async () => {
			const admin = await createTestUser({ role: "admin" });
			const uniqueEmail = `student-${Date.now()}@example.com`;
			const student = await createTestUser({
				role: "student",
				email: uniqueEmail,
				name: "Test Student",
			});
			const session = await createTestSession(admin);

			const { subscribeToMailchimp } = await import(
				"../../../src/lib/mailchimp"
			);
			const mockSubscribe = vi.mocked(subscribeToMailchimp);
			mockSubscribe.mockResolvedValue(undefined);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			const result = await caller.subscribeUserToMailchimp({
				userId: student.id,
			});

			expect(result).toEqual({ success: true });
			expect(mockSubscribe).toHaveBeenCalledWith(
				expect.objectContaining({
					email: uniqueEmail,
					name: "Test Student",
					tags: ["Knowledge Gap Guide"],
				}),
			);
		});

		it("should throw error if user not found", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});

			await expect(
				caller.subscribeUserToMailchimp({ userId: "non-existent-user" }),
			).rejects.toThrow("User not found or has no email");
		});
	});

	describe("loadUserAnalytics query", () => {
		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = adminRouter.createCaller({});

			await expect(
				caller.loadUserAnalytics({ userId: user.id }),
			).rejects.toThrow(/Admin access required/);
		});

		it("should return analytics events for user", async () => {
			const admin = await createTestUser({ role: "admin" });
			const student = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			// Create analytics events
			await testDb
				.insertInto("analyticsEvents")
				.values({
					userId: student.id,
					eventType: "lesson_viewed",
					metadata: { loId: 1 },
					processed: false,
				})
				.execute();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			const result = await caller.loadUserAnalytics({ userId: student.id });

			expect(result).toHaveLength(1);
			expect(result[0]).toEqual(
				expect.objectContaining({
					eventType: "lesson_viewed",
					processed: false,
				}),
			);
		});

		it("should include required event fields", async () => {
			const admin = await createTestUser({ role: "admin" });
			const student = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			// Create analytics event
			await testDb
				.insertInto("analyticsEvents")
				.values({
					userId: student.id,
					eventType: "test_event",
					metadata: {},
					processed: false,
				})
				.execute();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			const result = await caller.loadUserAnalytics({ userId: student.id });

			expect(result[0]).toHaveProperty("id");
			expect(result[0]).toHaveProperty("eventType");
			expect(result[0]).toHaveProperty("metadata");
			expect(result[0]).toHaveProperty("processed");
			expect(result[0]).toHaveProperty("createdAt");
		});

		it("should order events by createdAt descending", async () => {
			const admin = await createTestUser({ role: "admin" });
			const student = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			// Create events - database will assign createdAt automatically
			// We create them sequentially to ensure timestamp difference
			await testDb
				.insertInto("analyticsEvents")
				.values({
					userId: student.id,
					eventType: "event1",
					metadata: {},
					processed: false,
				})
				.execute();

			// Small delay to ensure different timestamps
			await new Promise((resolve) => setTimeout(resolve, 10));

			await testDb
				.insertInto("analyticsEvents")
				.values({
					userId: student.id,
					eventType: "event2",
					metadata: {},
					processed: false,
				})
				.execute();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			const result = await caller.loadUserAnalytics({ userId: student.id });

			// Most recent should be first
			expect(result[0].eventType).toBe("event2");
			expect(result[1].eventType).toBe("event1");
		});

		it("should return empty array when user has no events", async () => {
			const admin = await createTestUser({ role: "admin" });
			const student = await createTestUser({ role: "student" });
			const session = await createTestSession(admin);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			const result = await caller.loadUserAnalytics({ userId: student.id });

			expect(result).toEqual([]);
		});
	});
});
