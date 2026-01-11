import dayjs from "dayjs";
import { sql } from "kysely";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { adminRouter } from "../../../src/trpc/admin";
import {
	createTestAlu,
	createTestAluLO,
	createTestAluQuestion,
	createTestChapter,
	createTestEvaluation,
	createTestLearningObjective,
	createTestSession,
	createTestTitle,
	createTestUser,
	createTestZone,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { testDb } from "../../db/test-db";
import { mockSession } from "./utils";

// Mock dependencies
vi.mock("../../../src/lib/openai/operations", () => ({
	default: {
		parse: {
			defaultContent: vi.fn(),
			chapter0Content: vi.fn(),
			zones: vi.fn(),
			aluScenario: vi.fn(),
			aluQuestions: vi.fn(),
		},
	},
}));

vi.mock("../../../src/lib/openai/generateDiagram", () => ({
	generateDiagram: vi.fn(),
}));

vi.mock("../../../src/lib/storage/s3", () => ({
	uploadPngImage: vi.fn(),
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
				nodes: [
					{
						type: "text",
						content: "Generated lesson content",
					},
				],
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
				nodes: [
					{
						type: "text",
						content: "Generated lesson",
					},
				],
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

		it("should process image nodes and generate diagrams", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			// Mock operations
			const { default: operations } = await import(
				"../../../src/lib/openai/operations"
			);
			const mockOperations = vi.mocked(operations.parse.defaultContent);
			mockOperations.mockResolvedValue({
				nodes: [
					{
						type: "text",
						content: "# Introduction\n\nThis is the lesson intro.",
					},
					{
						type: "image",
						description: "A flowchart showing the process",
						altText: "Process flowchart",
					},
					{
						type: "text",
						content: "## Details\n\nMore content here.",
					},
				],
				multipleChoiceQuestions: [
					{
						text: "Test question?",
						options: ["A", "B", "C", "D"],
						correctOption: 0,
					},
				],
			});

			// Mock generateDiagram
			const { generateDiagram } = await import(
				"../../../src/lib/openai/generateDiagram"
			);
			const mockGenerateDiagram = vi.mocked(generateDiagram);
			mockGenerateDiagram.mockResolvedValue("base64imagedata");

			// Mock uploadPngImage
			const { uploadPngImage } = await import("../../../src/lib/storage/s3");
			const mockUploadPngImage = vi.mocked(uploadPngImage);
			mockUploadPngImage.mockResolvedValue(
				"https://cdn.example.com/diagram.png",
			);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			await caller.generateDefaultContent({ loId: lo.id });

			// Verify image generation was called
			expect(mockGenerateDiagram).toHaveBeenCalledWith(
				"A flowchart showing the process",
			);
			expect(mockUploadPngImage).toHaveBeenCalledWith("base64imagedata");

			// Verify lesson was saved with combined text and image nodes
			const updatedLO = await testDb
				.selectFrom("learningObjectives")
				.selectAll()
				.where("id", "=", lo.id)
				.executeTakeFirst();

			expect(updatedLO?.defaultLesson).toContain("# Introduction");
			expect(updatedLO?.defaultLesson).toContain(
				"![Process flowchart](https://cdn.example.com/diagram.png)",
			);
			expect(updatedLO?.defaultLesson).toContain("## Details");
		});

		it("should handle image generation failure with fallback", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			// Mock operations
			const { default: operations } = await import(
				"../../../src/lib/openai/operations"
			);
			const mockOperations = vi.mocked(operations.parse.defaultContent);
			mockOperations.mockResolvedValue({
				nodes: [
					{
						type: "text",
						content: "Text content",
					},
					{
						type: "image",
						description: "A complex diagram",
						altText: "Diagram",
					},
				],
				multipleChoiceQuestions: [],
			});

			// Mock generateDiagram to throw error
			const { generateDiagram } = await import(
				"../../../src/lib/openai/generateDiagram"
			);
			const mockGenerateDiagram = vi.mocked(generateDiagram);
			mockGenerateDiagram.mockRejectedValue(
				new Error("Image generation failed"),
			);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			await caller.generateDefaultContent({ loId: lo.id });

			// Verify lesson was saved with fallback text
			const updatedLO = await testDb
				.selectFrom("learningObjectives")
				.selectAll()
				.where("id", "=", lo.id)
				.executeTakeFirst();

			expect(updatedLO?.defaultLesson).toContain("Text content");
			expect(updatedLO?.defaultLesson).toContain(
				"_[Diagram: A complex diagram]_",
			);
		});

		it("should process multiple image nodes correctly", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			// Mock operations with multiple image nodes
			const { default: operations } = await import(
				"../../../src/lib/openai/operations"
			);
			const mockOperations = vi.mocked(operations.parse.defaultContent);
			mockOperations.mockResolvedValue({
				nodes: [
					{
						type: "image",
						description: "Diagram 1",
						altText: "First diagram",
					},
					{
						type: "text",
						content: "Middle text",
					},
					{
						type: "image",
						description: "Diagram 2",
						altText: "Second diagram",
					},
				],
				multipleChoiceQuestions: [],
			});

			// Mock generateDiagram to return different data for each call
			const { generateDiagram } = await import(
				"../../../src/lib/openai/generateDiagram"
			);
			const mockGenerateDiagram = vi.mocked(generateDiagram);
			mockGenerateDiagram
				.mockResolvedValueOnce("base64data1")
				.mockResolvedValueOnce("base64data2");

			// Mock uploadPngImage to return different URLs
			const { uploadPngImage } = await import("../../../src/lib/storage/s3");
			const mockUploadPngImage = vi.mocked(uploadPngImage);
			mockUploadPngImage
				.mockResolvedValueOnce("https://cdn.example.com/diagram1.png")
				.mockResolvedValueOnce("https://cdn.example.com/diagram2.png");

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			await caller.generateDefaultContent({ loId: lo.id });

			// Verify both images were generated
			expect(mockGenerateDiagram).toHaveBeenCalledTimes(2);
			expect(mockGenerateDiagram).toHaveBeenNthCalledWith(1, "Diagram 1");
			expect(mockGenerateDiagram).toHaveBeenNthCalledWith(2, "Diagram 2");

			expect(mockUploadPngImage).toHaveBeenCalledTimes(2);

			// Verify lesson contains both images with correct alt text
			const updatedLO = await testDb
				.selectFrom("learningObjectives")
				.selectAll()
				.where("id", "=", lo.id)
				.executeTakeFirst();

			expect(updatedLO?.defaultLesson).toContain(
				"![First diagram](https://cdn.example.com/diagram1.png)",
			);
			expect(updatedLO?.defaultLesson).toContain("Middle text");
			expect(updatedLO?.defaultLesson).toContain(
				"![Second diagram](https://cdn.example.com/diagram2.png)",
			);
		});
	});

	describe("regenerateDefaultContent mutation", () => {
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
				caller.regenerateDefaultContent({ loId: lo.id }),
			).rejects.toThrow(/Admin access required/);
		});

		it("should delete old default questions and create new ones in transaction", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id, {
				defaultLesson: "Old lesson content",
			});

			// Create some old default questions
			await sql`
				INSERT INTO questions (lo_id, eval_id, text, type, options, correct_option)
				VALUES
					(${lo.id}, NULL, ${"Old question 1?"}, ${"multiple_choice"}, ${JSON.stringify(["A", "B", "C", "D"])}::jsonb, ${0}),
					(${lo.id}, NULL, ${"Old question 2?"}, ${"multiple_choice"}, ${JSON.stringify(["X", "Y", "Z", "W"])}::jsonb, ${1})
			`.execute(testDb);

			// Mock operations
			const { default: operations } = await import(
				"../../../src/lib/openai/operations"
			);
			const mockOperations = vi.mocked(operations.parse.defaultContent);
			mockOperations.mockResolvedValue({
				nodes: [
					{
						type: "text",
						content: "New lesson content with diagrams",
					},
					{
						type: "image",
						description: "A new diagram",
						altText: "New diagram",
					},
				],
				multipleChoiceQuestions: [
					{
						text: "New question 1?",
						options: ["1", "2", "3", "4"],
						correctOption: 2,
					},
					{
						text: "New question 2?",
						options: ["P", "Q", "R", "S"],
						correctOption: 3,
					},
					{
						text: "New question 3?",
						options: ["E", "F", "G", "H"],
						correctOption: 0,
					},
				],
			});

			// Mock image generation
			const { generateDiagram } = await import(
				"../../../src/lib/openai/generateDiagram"
			);
			const mockGenerateDiagram = vi.mocked(generateDiagram);
			mockGenerateDiagram.mockResolvedValue("newimagedata");

			const { uploadPngImage } = await import("../../../src/lib/storage/s3");
			const mockUploadPngImage = vi.mocked(uploadPngImage);
			mockUploadPngImage.mockResolvedValue(
				"https://cdn.example.com/new-diagram.png",
			);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			await caller.regenerateDefaultContent({ loId: lo.id });

			// Verify old questions were deleted and new ones created
			const questions = await testDb
				.selectFrom("questions")
				.selectAll()
				.where("loId", "=", lo.id)
				.where("evalId", "is", null)
				.orderBy("id", "asc")
				.execute();

			expect(questions).toHaveLength(3);
			expect(questions[0].text).toBe("New question 1?");
			expect(questions[1].text).toBe("New question 2?");
			expect(questions[2].text).toBe("New question 3?");

			// Verify lesson was updated
			const updatedLO = await testDb
				.selectFrom("learningObjectives")
				.selectAll()
				.where("id", "=", lo.id)
				.executeTakeFirst();

			expect(updatedLO?.defaultLesson).toContain("New lesson content");
			expect(updatedLO?.defaultLesson).toContain(
				"![New diagram](https://cdn.example.com/new-diagram.png)",
			);
			expect(updatedLO?.defaultLesson).not.toContain("Old lesson content");
		});

		it("should not delete questions with evalId (user-specific questions)", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id);
			const lo = await createTestLearningObjective(chapter.id);

			// Create evaluation for a user
			const evaluation = await createTestEvaluation(admin.id, lo.id);

			// Create a user-specific question (with evalId) and a default question
			await sql`
				INSERT INTO questions (lo_id, eval_id, text, type, options, correct_option)
				VALUES
					(NULL, ${evaluation.id}, ${"User-specific question"}, ${"multiple_choice"}, ${JSON.stringify(["A", "B", "C", "D"])}::jsonb, ${0}),
					(${lo.id}, NULL, ${"Default question"}, ${"multiple_choice"}, ${JSON.stringify(["X", "Y", "Z", "W"])}::jsonb, ${1})
			`.execute(testDb);

			// Mock operations
			const { default: operations } = await import(
				"../../../src/lib/openai/operations"
			);
			const mockOperations = vi.mocked(operations.parse.defaultContent);
			mockOperations.mockResolvedValue({
				nodes: [
					{
						type: "text",
						content: "Regenerated lesson",
					},
				],
				multipleChoiceQuestions: [
					{
						text: "New default question",
						options: ["1", "2", "3", "4"],
						correctOption: 0,
					},
				],
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			await caller.regenerateDefaultContent({ loId: lo.id });

			// Verify user-specific question was preserved
			const userQuestion = await testDb
				.selectFrom("questions")
				.selectAll()
				.where("loId", "is", null)
				.where("evalId", "=", evaluation.id)
				.executeTakeFirst();

			expect(userQuestion).toBeDefined();
			expect(userQuestion?.text).toBe("User-specific question");

			// Verify default question was replaced
			const defaultQuestions = await testDb
				.selectFrom("questions")
				.selectAll()
				.where("loId", "=", lo.id)
				.where("evalId", "is", null)
				.execute();

			expect(defaultQuestions).toHaveLength(1);
			expect(defaultQuestions[0].text).toBe("New default question");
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

	describe("createChapter0 mutation", () => {
		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);
			const title = await createTestTitle();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = adminRouter.createCaller({});

			await expect(
				caller.createChapter0({ titleId: title.id }),
			).rejects.toThrow(/Admin access required/);
		});

		it("should create Chapter 0 with learning objective for title", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			const result = await caller.createChapter0({ titleId: title.id });

			expect(result).toEqual({ success: true });

			// Verify chapter was created with num=0
			const chapter = await testDb
				.selectFrom("chapters")
				.selectAll()
				.where("titleId", "=", title.id)
				.where("num", "=", 0)
				.executeTakeFirst();

			expect(chapter).toBeDefined();
			expect(chapter?.name).toBe("Getting Started");
			expect(chapter?.slug).toBe("getting-started");
			if (!chapter) return;

			// Verify learning objective was created
			const lo = await testDb
				.selectFrom("learningObjectives")
				.selectAll()
				.where("chapterId", "=", chapter.id)
				.executeTakeFirst();

			expect(lo).toBeDefined();
			expect(lo?.name).toBe("How Knowledge Gap Guide Works");
			expect(lo?.slug).toBe("how-it-works");
			expect(lo?.defaultLesson).toBe("");
		});

		it("should throw error if Chapter 0 already exists", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();

			// Create Chapter 0 first
			await createTestChapter(title.id, { num: 0 });

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});

			await expect(
				caller.createChapter0({ titleId: title.id }),
			).rejects.toThrow(/Chapter 0 already exists/);
		});
	});

	describe("generateChapter0Content mutation", () => {
		it("should require admin role", async () => {
			const user = await createTestUser({ role: "student" });
			const session = await createTestSession(user);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id, { num: 0 });
			await createTestLearningObjective(chapter.id);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = adminRouter.createCaller({});

			await expect(
				caller.generateChapter0Content({ titleSlug: title.slug }),
			).rejects.toThrow(/Admin access required/);
		});

		it("should generate lesson and questions for Chapter 0", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id, { num: 0 });
			const lo = await createTestLearningObjective(chapter.id);

			const { default: operations } = await import(
				"../../../src/lib/openai/operations"
			);
			const mockOperations = vi.mocked(operations.parse.chapter0Content);
			mockOperations.mockResolvedValue({
				lesson:
					"# Welcome to Knowledge Gap Guide\n\nThis is the onboarding lesson.",
				multipleChoiceQuestions: [
					{
						text: "What happens after you answer a question?",
						options: [
							"Nothing",
							"You get AI feedback",
							"The app crashes",
							"You lose points",
						],
						correctOption: 1,
					},
					{
						text: "What do you get after completing a chapter?",
						options: ["A certificate", "Flashcards", "A refund", "Nothing"],
						correctOption: 1,
					},
					{
						text: "What is cloud computing?",
						options: [
							"Storing files locally",
							"Computing in the clouds",
							"Delivering services over the internet",
							"A type of weather",
						],
						correctOption: 2,
					},
				],
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			const result = await caller.generateChapter0Content({
				titleSlug: title.slug,
			});

			expect(result).toEqual({ success: true, loId: lo.id });

			// Verify lesson was updated
			const updatedLO = await testDb
				.selectFrom("learningObjectives")
				.selectAll()
				.where("id", "=", lo.id)
				.executeTakeFirst();

			expect(updatedLO?.defaultLesson).toContain(
				"Welcome to Knowledge Gap Guide",
			);

			// Verify questions were created
			const questions = await testDb
				.selectFrom("questions")
				.selectAll()
				.where("loId", "=", lo.id)
				.orderBy("num", "asc")
				.execute();

			expect(questions).toHaveLength(3);
			expect(questions[0].text).toBe(
				"What happens after you answer a question?",
			);
			expect(questions[1].text).toBe(
				"What do you get after completing a chapter?",
			);
			expect(questions[2].text).toBe("What is cloud computing?");
		});

		it("should delete old questions when regenerating", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			const chapter = await createTestChapter(title.id, { num: 0 });
			const lo = await createTestLearningObjective(chapter.id, {
				defaultLesson: "Old lesson",
			});

			// Create old default questions
			await sql`
				INSERT INTO questions (lo_id, eval_id, text, type, options, correct_option, num)
				VALUES
					(${lo.id}, NULL, ${"Old question 1"}, ${"multiple_choice"}, ${JSON.stringify(["A", "B", "C", "D"])}::jsonb, ${0}, ${1}),
					(${lo.id}, NULL, ${"Old question 2"}, ${"multiple_choice"}, ${JSON.stringify(["A", "B", "C", "D"])}::jsonb, ${0}, ${2})
			`.execute(testDb);

			const { default: operations } = await import(
				"../../../src/lib/openai/operations"
			);
			const mockOperations = vi.mocked(operations.parse.chapter0Content);
			mockOperations.mockResolvedValue({
				lesson: "New lesson content",
				multipleChoiceQuestions: [
					{
						text: "New question",
						options: ["1", "2", "3", "4"],
						correctOption: 0,
					},
				],
			});

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			await caller.generateChapter0Content({ titleSlug: title.slug });

			// Verify old questions were deleted and new one created
			const questions = await testDb
				.selectFrom("questions")
				.selectAll()
				.where("loId", "=", lo.id)
				.execute();

			expect(questions).toHaveLength(1);
			expect(questions[0].text).toBe("New question");
		});

		it("should throw error if Chapter 0 does not exist", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			// No Chapter 0 created

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});

			await expect(
				caller.generateChapter0Content({ titleSlug: title.slug }),
			).rejects.toThrow();
		});
	});

	describe("generateZones mutation", () => {
		it("should generate zones and ALU shells for a title", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();

			const { default: operations } = await import(
				"../../../src/lib/openai/operations"
			);
			vi.mocked(operations.parse.zones).mockResolvedValue({
				zones: [
					{
						name: "Test Zone 1",
						description: "Description for zone 1",
						alus: [
							{
								name: "ALU 1-1",
								coreConcepts: ["Concept A", "Concept B", "Concept C"],
							},
							{
								name: "ALU 1-2",
								coreConcepts: ["Concept D", "Concept E", "Concept F"],
							},
						],
					},
					{
						name: "Test Zone 2",
						description: "Description for zone 2",
						alus: [
							{
								name: "ALU 2-1",
								coreConcepts: ["Concept G", "Concept H", "Concept I"],
							},
						],
					},
				],
			});

			const { auth } = await import("../../../src/lib/auth");
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, admin),
			);

			const caller = adminRouter.createCaller({});
			const result = await caller.generateZones({ titleId: title.id });

			expect(result.success).toBe(true);
			expect(result.zones).toHaveLength(2);
			expect(result.zones[0].name).toBe("Test Zone 1");
			expect(result.zones[0].aluCount).toBe(2);
			expect(result.zones[1].name).toBe("Test Zone 2");
			expect(result.zones[1].aluCount).toBe(1);

			// Verify zones were created in DB
			const dbZones = await testDb
				.selectFrom("zones")
				.selectAll()
				.where("titleId", "=", title.id)
				.orderBy("num")
				.execute();

			expect(dbZones).toHaveLength(2);
			expect(dbZones[0].name).toBe("Test Zone 1");
			expect(dbZones[0].num).toBe(1);

			// Verify ALU shells were created
			const dbAlus = await testDb
				.selectFrom("alus")
				.selectAll()
				.where("zoneId", "=", dbZones[0].id)
				.orderBy("num")
				.execute();

			expect(dbAlus).toHaveLength(2);
			expect(dbAlus[0].name).toBe("ALU 1-1");
			expect(dbAlus[0].scenario).toBeNull(); // Shell - no scenario yet
		});

		it("should update title contentModel to alu", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();

			const { default: operations } = await import(
				"../../../src/lib/openai/operations"
			);
			vi.mocked(operations.parse.zones).mockResolvedValue({
				zones: [
					{
						name: "Zone",
						description: "Description",
						alus: [{ name: "ALU", coreConcepts: ["A", "B", "C"] }],
					},
				],
			});

			const { auth } = await import("../../../src/lib/auth");
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, admin),
			);

			const caller = adminRouter.createCaller({});
			await caller.generateZones({ titleId: title.id });

			// Verify contentModel was updated
			const updatedTitle = await testDb
				.selectFrom("titles")
				.select("contentModel")
				.where("id", "=", title.id)
				.executeTakeFirst();
			expect(updatedTitle?.contentModel).toBe("alu");
		});
	});

	describe("generateAlu mutation", () => {
		it("should generate content for an ALU shell", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id);

			// Create ALU shell (no scenario)
			const aluShell = await testDb
				.insertInto("alus")
				.values({
					zoneId: zone.id,
					num: 1,
					name: "Test ALU Shell",
					slug: "test-alu-shell",
					scenario: null,
					coreConcepts: sql`${JSON.stringify(["Concept 1", "Concept 2", "Concept 3"])}::jsonb`,
				})
				.returningAll()
				.executeTakeFirstOrThrow();

			const { default: operations } = await import(
				"../../../src/lib/openai/operations"
			);
			vi.mocked(operations.parse.aluScenario).mockResolvedValue({
				scenarioNodes: [{ type: "text", content: "This is a test scenario." }],
				keyLearningPoints: ["Point 1", "Point 2", "Point 3"],
				learningObjectives: [
					{
						name: "Test LO 1",
						description: "Description 1",
						successCriteria: ["C1", "C2"],
					},
					{
						name: "Test LO 2",
						description: "Description 2",
						successCriteria: ["C3", "C4"],
					},
				],
			});
			vi.mocked(operations.parse.aluQuestions).mockResolvedValue({
				questions: [
					{
						num: 1,
						text: "Test question 1?",
						options: ["A", "B", "C", "D"],
						correctOption: 0,
						hint: "Hint 1",
						loWeights: [
							{ loNum: 1, weight: 0.7 },
							{ loNum: 2, weight: 0.3 },
						],
					},
					{
						num: 2,
						text: "Test question 2?",
						options: ["A", "B", "C", "D"],
						correctOption: 1,
						hint: "Hint 2",
						loWeights: [{ loNum: 2, weight: 1.0 }],
					},
				],
			});

			const { auth } = await import("../../../src/lib/auth");
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, admin),
			);

			const caller = adminRouter.createCaller({});
			const result = await caller.generateAlu({ aluId: aluShell.id });

			expect(result.success).toBe(true);
			expect(result.aluId).toBe(aluShell.id);
			expect(result.loCount).toBe(2);
			expect(result.questionCount).toBe(2);

			// Verify ALU was updated with scenario
			const updatedAlu = await testDb
				.selectFrom("alus")
				.selectAll()
				.where("id", "=", aluShell.id)
				.executeTakeFirst();

			expect(updatedAlu?.scenario).toBe("This is a test scenario.");

			// Verify LOs were created
			const los = await testDb
				.selectFrom("aluLearningObjectives")
				.selectAll()
				.where("aluId", "=", aluShell.id)
				.orderBy("num")
				.execute();

			expect(los).toHaveLength(2);
			expect(los[0].name).toBe("Test LO 1");

			// Verify questions were created
			const questions = await testDb
				.selectFrom("aluQuestions")
				.selectAll()
				.where("aluId", "=", aluShell.id)
				.orderBy("num")
				.execute();

			expect(questions).toHaveLength(2);
			expect(questions[0].text).toBe("Test question 1?");
		});

		it("should throw error if ALU already has content", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id, {
				scenario: "Existing scenario content",
			});

			const { auth } = await import("../../../src/lib/auth");
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, admin),
			);

			const caller = adminRouter.createCaller({});

			await expect(caller.generateAlu({ aluId: alu.id })).rejects.toThrow(
				"ALU already has content generated",
			);
		});

		it("should throw error for non-existent ALU", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);

			const { auth } = await import("../../../src/lib/auth");
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, admin),
			);

			const caller = adminRouter.createCaller({});

			await expect(caller.generateAlu({ aluId: 99999 })).rejects.toThrow();
		});

		it("should handle LLM scenario generation failure gracefully", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id);

			// Create ALU shell
			const aluShell = await testDb
				.insertInto("alus")
				.values({
					zoneId: zone.id,
					num: 1,
					name: "Failing ALU Shell",
					slug: "failing-alu-shell",
					scenario: null,
					coreConcepts: sql`${JSON.stringify(["Concept 1", "Concept 2", "Concept 3"])}::jsonb`,
				})
				.returningAll()
				.executeTakeFirstOrThrow();

			const { default: operations } = await import(
				"../../../src/lib/openai/operations"
			);
			vi.mocked(operations.parse.aluScenario).mockRejectedValue(
				new Error("LLM API rate limit exceeded"),
			);

			const { auth } = await import("../../../src/lib/auth");
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, admin),
			);

			const caller = adminRouter.createCaller({});

			await expect(caller.generateAlu({ aluId: aluShell.id })).rejects.toThrow(
				"LLM API rate limit exceeded",
			);

			// Verify ALU was not modified (still a shell)
			const unchangedAlu = await testDb
				.selectFrom("alus")
				.select("scenario")
				.where("id", "=", aluShell.id)
				.executeTakeFirst();
			expect(unchangedAlu?.scenario).toBeNull();
		});

		it("should handle LLM questions generation failure gracefully", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id);

			// Create ALU shell
			const aluShell = await testDb
				.insertInto("alus")
				.values({
					zoneId: zone.id,
					num: 1,
					name: "Questions Fail Shell",
					slug: "questions-fail-shell",
					scenario: null,
					coreConcepts: sql`${JSON.stringify(["Concept A", "Concept B", "Concept C"])}::jsonb`,
				})
				.returningAll()
				.executeTakeFirstOrThrow();

			const { default: operations } = await import(
				"../../../src/lib/openai/operations"
			);
			// Scenario succeeds
			vi.mocked(operations.parse.aluScenario).mockResolvedValue({
				scenarioNodes: [{ type: "text", content: "Scenario text." }],
				keyLearningPoints: ["Point 1"],
				learningObjectives: [
					{
						name: "LO 1",
						description: "Description",
						successCriteria: ["C1"],
					},
				],
			});
			// Questions fail
			vi.mocked(operations.parse.aluQuestions).mockRejectedValue(
				new Error("LLM connection timeout"),
			);

			const { auth } = await import("../../../src/lib/auth");
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, admin),
			);

			const caller = adminRouter.createCaller({});

			await expect(caller.generateAlu({ aluId: aluShell.id })).rejects.toThrow(
				"LLM connection timeout",
			);

			// Note: LOs are committed in a separate transaction before questions generation,
			// so they will persist even if questions fail. This is expected behavior.
			// The scenario and LOs are committed first, then questions in a separate transaction.
			const los = await testDb
				.selectFrom("aluLearningObjectives")
				.select("id")
				.where("aluId", "=", aluShell.id)
				.execute();
			expect(los).toHaveLength(1); // LO was committed before questions generation failed

			// Questions should NOT be created since the second transaction failed
			const questions = await testDb
				.selectFrom("aluQuestions")
				.select("id")
				.where("aluId", "=", aluShell.id)
				.execute();
			expect(questions).toHaveLength(0);
		});
	});

	describe("generateZones mutation - error scenarios", () => {
		it("should handle LLM zones generation failure", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();

			const { default: operations } = await import(
				"../../../src/lib/openai/operations"
			);
			vi.mocked(operations.parse.zones).mockRejectedValue(
				new Error("OpenAI service unavailable"),
			);

			const { auth } = await import("../../../src/lib/auth");
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, admin),
			);

			const caller = adminRouter.createCaller({});

			await expect(caller.generateZones({ titleId: title.id })).rejects.toThrow(
				"OpenAI service unavailable",
			);

			// Verify no zones were created
			const zones = await testDb
				.selectFrom("zones")
				.select("id")
				.where("titleId", "=", title.id)
				.execute();
			expect(zones).toHaveLength(0);

			// Verify contentModel was not changed from default 'legacy'
			const unchangedTitle = await testDb
				.selectFrom("titles")
				.select("contentModel")
				.where("id", "=", title.id)
				.executeTakeFirst();
			expect(unchangedTitle?.contentModel).toBe("legacy");
		});

		it("should throw error for non-existent title", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);

			const { auth } = await import("../../../src/lib/auth");
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, admin),
			);

			const caller = adminRouter.createCaller({});

			await expect(
				caller.generateZones({ titleId: 99999 }),
			).rejects.toThrow();
		});
	});

	describe("listZones query", () => {
		it("should list zones with ALU counts", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();

			const zone1 = await createTestZone(title.id, { num: 1, name: "Zone 1" });
			const zone2 = await createTestZone(title.id, { num: 2, name: "Zone 2" });

			// Add ALUs to zone1 (2 with content, 1 shell)
			await createTestAlu(zone1.id, { num: 1, scenario: "Scenario 1" });
			await createTestAlu(zone1.id, { num: 2, scenario: "Scenario 2" });
			await testDb
				.insertInto("alus")
				.values({
					zoneId: zone1.id,
					num: 3,
					name: "Shell ALU",
					slug: "shell-alu",
					scenario: null,
				})
				.execute();

			// Add 1 ALU to zone2
			await createTestAlu(zone2.id, { num: 1, scenario: "Scenario 3" });

			const { auth } = await import("../../../src/lib/auth");
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, admin),
			);

			const caller = adminRouter.createCaller({});
			const result = await caller.listZones({ titleId: title.id });

			expect(result).toHaveLength(2);
			expect(result[0].name).toBe("Zone 1");
			expect(result[0].aluCount).toBe(3);
			expect(result[0].completeAluCount).toBe(2);
			expect(result[0].shellCount).toBe(1);
			expect(result[1].name).toBe("Zone 2");
			expect(result[1].aluCount).toBe(1);
			expect(result[1].completeAluCount).toBe(1);
		});

		it("should return empty array for title with no zones", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();

			const { auth } = await import("../../../src/lib/auth");
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, admin),
			);

			const caller = adminRouter.createCaller({});
			const result = await caller.listZones({ titleId: title.id });

			expect(result).toHaveLength(0);
		});
	});

	describe("listAlus query", () => {
		it("should list ALUs for a zone with details", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id);

			const alu1 = await createTestAlu(zone.id, {
				num: 1,
				scenario: "Scenario 1",
			});
			await testDb
				.insertInto("alus")
				.values({
					zoneId: zone.id,
					num: 2,
					name: "Shell ALU",
					slug: "shell-alu",
					scenario: null,
					coreConcepts: sql`${JSON.stringify(["Concept A", "Concept B", "Concept C"])}::jsonb`,
				})
				.execute();

			// Add questions and LOs to alu1
			await createTestAluQuestion(alu1.id, { num: 1 });
			await createTestAluQuestion(alu1.id, { num: 2 });
			await createTestAluLO(alu1.id, { num: 1 });

			const { auth } = await import("../../../src/lib/auth");
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, admin),
			);

			const caller = adminRouter.createCaller({});
			const result = await caller.listAlus({ zoneSlug: zone.slug });

			expect(result.zone).not.toBeNull();
			expect(result.zone?.name).toBe(zone.name);
			expect(result.alus).toHaveLength(2);
			expect(result.alus[0].isShell).toBe(false);
			expect(result.alus[0].questionCount).toBe(2);
			expect(result.alus[0].loCount).toBe(1);
			expect(result.alus[1].isShell).toBe(true);
			expect(result.alus[1].coreConcepts).toEqual([
				"Concept A",
				"Concept B",
				"Concept C",
			]);
		});

		it("should return null zone for non-existent zone slug", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);

			const { auth } = await import("../../../src/lib/auth");
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, admin),
			);

			const caller = adminRouter.createCaller({});
			const result = await caller.listAlus({ zoneSlug: "non-existent" });

			expect(result.zone).toBeNull();
			expect(result.alus).toHaveLength(0);
		});
	});

	describe("getAluDetails query", () => {
		it("should return detailed ALU info with LOs and questions", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			await testDb
				.updateTable("titles")
				.set({ contentModel: "alu" })
				.where("id", "=", title.id)
				.execute();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id, {
				scenario: "Detailed scenario content",
			});

			const lo1 = await createTestAluLO(alu.id, { num: 1, name: "LO 1" });
			const lo2 = await createTestAluLO(alu.id, { num: 2, name: "LO 2" });

			const question1 = await createTestAluQuestion(alu.id, {
				num: 1,
				text: "Question 1?",
			});
			const question2 = await createTestAluQuestion(alu.id, {
				num: 2,
				text: "Question 2?",
			});

			// Add question-LO weights
			await testDb
				.insertInto("questionLoWeights")
				.values([
					{ questionId: question1.id, loId: lo1.id, weight: 0.8 },
					{ questionId: question1.id, loId: lo2.id, weight: 0.2 },
					{ questionId: question2.id, loId: lo2.id, weight: 1.0 },
				])
				.execute();

			const { auth } = await import("../../../src/lib/auth");
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, admin),
			);

			const caller = adminRouter.createCaller({});
			const result = await caller.getAluDetails({ aluId: alu.id });

			expect(result.alu.scenario).toBe("Detailed scenario content");
			expect(result.learningObjectives).toHaveLength(2);
			expect(result.learningObjectives[0].name).toBe("LO 1");
			expect(result.questions).toHaveLength(2);
			expect(result.questions[0].text).toBe("Question 1?");
			expect(result.questions[0].loWeights).toHaveLength(2);
			expect(result.questions[0].loWeights[0]).toEqual({
				loId: lo1.id,
				weight: 0.8,
			});
		});

		it("should throw error for non-existent ALU", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);

			const { auth } = await import("../../../src/lib/auth");
			vi.mocked(auth.api.getSession).mockResolvedValue(
				mockSession(session, admin),
			);

			const caller = adminRouter.createCaller({});

			await expect(caller.getAluDetails({ aluId: 99999 })).rejects.toThrow();
		});
	});
});
