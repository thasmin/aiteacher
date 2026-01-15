import dayjs from "dayjs";
import { sql } from "kysely";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { adminRouter } from "../../../src/trpc/admin";
import {
	createTestAlu,
	createTestAluLO,
	createTestAluQuestion,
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

		it("should not delete anonymous users with completed ALU sessions", async () => {
			const admin = await createTestUser({ role: "admin" });
			const session = await createTestSession(admin);
			const title = await createTestTitle();
			const zone = await createTestZone(title.id);
			const alu = await createTestAlu(zone.id);

			// Create an old anonymous user with an ALU session
			const oldAnonUserWithSession = await createTestUser({
				isAnonymous: true,
				createdAt: dayjs().subtract(4, "days").toDate(),
			});
			// Also create one that will be deleted so the cleanup has users to delete
			await createTestUser({
				isAnonymous: true,
				createdAt: dayjs().subtract(4, "days").toDate(),
			});
			await testDb
				.insertInto("aluSessions")
				.values({
					userId: oldAnonUserWithSession.id,
					aluId: alu.id,
					startedAt: new Date(),
					completedAt: new Date(),
				})
				.execute();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, admin));

			const caller = adminRouter.createCaller({});
			await caller.cleanAnonymousUsers();

			// User with ALU session should not be deleted
			const userExists = await testDb
				.selectFrom("users")
				.selectAll()
				.where("id", "=", oldAnonUserWithSession.id)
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

			// Verify contentModel was not changed from default 'alu'
			const unchangedTitle = await testDb
				.selectFrom("titles")
				.select("contentModel")
				.where("id", "=", title.id)
				.executeTakeFirst();
			expect(unchangedTitle?.contentModel).toBe("alu");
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
