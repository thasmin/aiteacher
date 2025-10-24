import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { goalsRouter } from "../../../src/trpc/goals";
import {
	createTestSession,
	createTestTitle,
	createTestUser,
} from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { testDb } from "../../db/test-db";
import { mockSession } from "./utils";

vi.mock("../../../postgres/utils", () => ({
	notifyBugsnag: vi.fn(),
	startBugsnag: vi.fn(),
}));

describe("Goals Router", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		vi.clearAllMocks();
	});

	describe("getGoal query", () => {
		it("should return null when goal does not exist", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = goalsRouter.createCaller({});
			const result = await caller.getGoal({ titleId: title.id });

			expect(result).toBeNull();
		});

		it("should return goal when it exists for the user", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			// Create a goal
			const targetDate = "2025-12-31";
			await testDb
				.insertInto("goals")
				.values({
					userId: user.id,
					titleId: title.id,
					targetDate,
				})
				.execute();

			const caller = goalsRouter.createCaller({});
			const result = await caller.getGoal({ titleId: title.id });

			expect(result).toBeDefined();
			expect(result?.targetDate).toBeInstanceOf(Date);
			expect(result?.targetDate.toISOString().split("T")[0]).toBe(targetDate);
		});

		it("should not return goals from other users", async () => {
			const user1 = await createTestUser();
			const user2 = await createTestUser({
				email: `other-user-${Date.now()}@example.com`,
			});
			const session = await createTestSession(user1);
			const title = await createTestTitle();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user1));

			// Create a goal for user2
			await testDb
				.insertInto("goals")
				.values({
					userId: user2.id,
					titleId: title.id,
					targetDate: "2025-12-31",
				})
				.execute();

			const caller = goalsRouter.createCaller({});
			const result = await caller.getGoal({ titleId: title.id });

			// user1 should not see user2's goal
			expect(result).toBeNull();
		});
	});

	describe("setGoal mutation", () => {
		it("should create a new goal when none exists", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const targetDate = "2025-12-31";
			const caller = goalsRouter.createCaller({});
			const result = await caller.setGoal({
				titleId: title.id,
				targetDate,
			});

			expect(result).toMatchObject({
				success: true,
				updated: false, // false means it was created, not updated
			});

			// Verify the goal was created in the database
			const goal = await testDb
				.selectFrom("goals")
				.selectAll()
				.where("userId", "=", user.id)
				.where("titleId", "=", title.id)
				.executeTakeFirst();

			expect(goal).toBeDefined();
			expect(goal?.userId).toBe(user.id);
			expect(goal?.titleId).toBe(title.id);
			expect(goal?.targetDate).toBeInstanceOf(Date);
			expect(goal?.targetDate.toISOString().split("T")[0]).toBe(targetDate);
		});

		it("should update an existing goal", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			// Create an initial goal
			const initialDate = "2025-06-30";
			await testDb
				.insertInto("goals")
				.values({
					userId: user.id,
					titleId: title.id,
					targetDate: initialDate,
				})
				.execute();

			// Update the goal
			const newDate = "2025-12-31";
			const caller = goalsRouter.createCaller({});
			const result = await caller.setGoal({
				titleId: title.id,
				targetDate: newDate,
			});

			expect(result).toMatchObject({
				success: true,
				updated: true, // true means it was updated
			});

			// Verify the goal was updated in the database
			const goal = await testDb
				.selectFrom("goals")
				.selectAll()
				.where("userId", "=", user.id)
				.where("titleId", "=", title.id)
				.executeTakeFirst();

			expect(goal).toBeDefined();
			expect(goal?.userId).toBe(user.id);
			expect(goal?.titleId).toBe(title.id);
			expect(goal?.targetDate).toBeInstanceOf(Date);
			expect(goal?.targetDate.toISOString().split("T")[0]).toBe(newDate);
		});

		it("should update the updatedAt timestamp when updating a goal", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			// Create an initial goal
			const initialDate = "2025-06-30";
			await testDb
				.insertInto("goals")
				.values({
					userId: user.id,
					titleId: title.id,
					targetDate: initialDate,
				})
				.execute();

			const goalBefore = await testDb
				.selectFrom("goals")
				.select(["updatedAt"])
				.where("userId", "=", user.id)
				.where("titleId", "=", title.id)
				.executeTakeFirst();

			// Wait a bit to ensure timestamp difference
			await new Promise((resolve) => setTimeout(resolve, 10));

			// Update the goal
			const caller = goalsRouter.createCaller({});
			await caller.setGoal({
				titleId: title.id,
				targetDate: "2025-12-31",
			});

			const goalAfter = await testDb
				.selectFrom("goals")
				.select(["updatedAt"])
				.where("userId", "=", user.id)
				.where("titleId", "=", title.id)
				.executeTakeFirst();

			// Verify updatedAt changed
			expect(goalAfter?.updatedAt).toBeDefined();
			expect(goalBefore?.updatedAt).toBeDefined();
			if (goalBefore?.updatedAt && goalAfter?.updatedAt) {
				expect(goalAfter.updatedAt.getTime()).toBeGreaterThan(
					goalBefore.updatedAt.getTime(),
				);
			}
		});

		it("should only affect the user's own goals", async () => {
			const user1 = await createTestUser();
			const user2 = await createTestUser({
				email: `other-user-${Date.now()}@example.com`,
			});
			const session = await createTestSession(user1);
			const title = await createTestTitle();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user1));

			// Create a goal for user2
			await testDb
				.insertInto("goals")
				.values({
					userId: user2.id,
					titleId: title.id,
					targetDate: "2025-06-30",
				})
				.execute();

			// user1 sets their own goal
			const caller = goalsRouter.createCaller({});
			await caller.setGoal({
				titleId: title.id,
				targetDate: "2025-12-31",
			});

			// Verify user2's goal is unchanged
			const user2Goal = await testDb
				.selectFrom("goals")
				.selectAll()
				.where("userId", "=", user2.id)
				.where("titleId", "=", title.id)
				.executeTakeFirst();

			expect(user2Goal).toBeDefined();
			expect(user2Goal?.userId).toBe(user2.id);
			expect(user2Goal?.titleId).toBe(title.id);
			expect(user2Goal?.targetDate).toBeInstanceOf(Date);
			expect(user2Goal?.targetDate.toISOString().split("T")[0]).toBe(
				"2025-06-30",
			); // unchanged

			// Verify user1's goal was created
			const user1Goal = await testDb
				.selectFrom("goals")
				.selectAll()
				.where("userId", "=", user1.id)
				.where("titleId", "=", title.id)
				.executeTakeFirst();

			expect(user1Goal).toBeDefined();
			expect(user1Goal?.userId).toBe(user1.id);
			expect(user1Goal?.titleId).toBe(title.id);
			expect(user1Goal?.targetDate).toBeInstanceOf(Date);
			expect(user1Goal?.targetDate.toISOString().split("T")[0]).toBe(
				"2025-12-31",
			);
		});
	});

	describe("deleteGoal mutation", () => {
		it("should delete a goal when it exists", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			// Create a goal
			await testDb
				.insertInto("goals")
				.values({
					userId: user.id,
					titleId: title.id,
					targetDate: "2025-12-31",
				})
				.execute();

			const caller = goalsRouter.createCaller({});
			const result = await caller.deleteGoal({ titleId: title.id });

			expect(result).toMatchObject({
				success: true,
			});

			// Verify the goal was deleted
			const goal = await testDb
				.selectFrom("goals")
				.selectAll()
				.where("userId", "=", user.id)
				.where("titleId", "=", title.id)
				.executeTakeFirst();

			expect(goal).toBeUndefined();
		});

		it("should succeed even when no goal exists", async () => {
			const user = await createTestUser();
			const session = await createTestSession(user);
			const title = await createTestTitle();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user));

			const caller = goalsRouter.createCaller({});
			const result = await caller.deleteGoal({ titleId: title.id });

			expect(result).toMatchObject({
				success: true,
			});
		});

		it("should only delete the user's own goals", async () => {
			const user1 = await createTestUser();
			const user2 = await createTestUser({
				email: `other-user-${Date.now()}@example.com`,
			});
			const session = await createTestSession(user1);
			const title = await createTestTitle();

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(session, user1));

			// Create goals for both users
			await testDb
				.insertInto("goals")
				.values({
					userId: user1.id,
					titleId: title.id,
					targetDate: "2025-12-31",
				})
				.execute();

			await testDb
				.insertInto("goals")
				.values({
					userId: user2.id,
					titleId: title.id,
					targetDate: "2025-12-31",
				})
				.execute();

			// user1 deletes their goal
			const caller = goalsRouter.createCaller({});
			await caller.deleteGoal({ titleId: title.id });

			// Verify user1's goal is deleted
			const user1Goal = await testDb
				.selectFrom("goals")
				.selectAll()
				.where("userId", "=", user1.id)
				.where("titleId", "=", title.id)
				.executeTakeFirst();

			expect(user1Goal).toBeUndefined();

			// Verify user2's goal still exists
			const user2Goal = await testDb
				.selectFrom("goals")
				.selectAll()
				.where("userId", "=", user2.id)
				.where("titleId", "=", title.id)
				.executeTakeFirst();

			expect(user2Goal).toBeDefined();
			expect(user2Goal?.userId).toBe(user2.id);
			expect(user2Goal?.titleId).toBe(title.id);
			expect(user2Goal?.targetDate).toBeInstanceOf(Date);
			expect(user2Goal?.targetDate.toISOString().split("T")[0]).toBe(
				"2025-12-31",
			);
		});
	});
});
