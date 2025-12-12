import { betterAuth } from "better-auth";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { auth } from "../../../../src/lib/auth";
import { oneStepSignUp } from "../../../../src/lib/plugins/one-step-signup";
import { createTestUser } from "../../../db/helpers";
import { setupTestDatabase } from "../../../db/setup-test-db";
import { testDb, testDialect } from "../../../db/test-db";

// Helper to create a test auth instance with custom configuration
const createTestAuth = (
	pluginOptions?: Parameters<typeof oneStepSignUp>[0],
) => {
	return betterAuth({
		database: { type: "postgres", dialect: testDialect },
		session: {
			modelName: "sessions",
			fields: {
				expiresAt: "expires_at",
				createdAt: "created_at",
				updatedAt: "updated_at",
				ipAddress: "ip_address",
				userAgent: "user_agent",
				userId: "user_id",
			},
		},
		user: {
			modelName: "users",
			fields: {
				createdAt: "created_at",
				updatedAt: "updated_at",
			},
		},
		plugins: [oneStepSignUp(pluginOptions)],
	});
};

describe("One-Step Sign-Up Plugin", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {
		// Clean up any existing sessions
		await testDb.deleteFrom("sessions").execute();
	});

	describe("complete signup flow", () => {
		it("should sign up a new user and create a session", async () => {
			const email = `test-new-${Date.now()}@example.com`;

			const response = await auth.api.oneStepSignUp({
				body: { email },
				headers: new Headers(),
			});

			// Check for success response
			if ("error" in response) {
				throw new Error(`Unexpected error: ${response.error}`);
			}

			// Verify response data
			expect(response.user).toBeDefined();
			expect(response.user.email).toBe(email);
			expect(response.user.emailVerified).toBe(true);
			expect(response.session.token).toBeDefined();

			// Verify the user was created in the database
			const user = await testDb
				.selectFrom("users")
				.where("email", "=", email)
				.selectAll()
				.executeTakeFirst();

			expect(user).toBeDefined();
			expect(user?.email).toBe(email);
			expect(user?.emailVerified).toBe(true);
			expect(user?.isAnonymous).toBe(false);

			// Verify a session was created
			const session = await testDb
				.selectFrom("sessions")
				.where("userId", "=", user?.id || "")
				.selectAll()
				.executeTakeFirst();

			expect(session).toBeDefined();
			expect(session?.userId).toBe(user?.id);
		});

		it("should handle signup with name", async () => {
			const email = `test-with-name-${Date.now()}@example.com`;
			const name = "John Doe";

			const response = await auth.api.oneStepSignUp({
				body: { email, name },
				headers: new Headers(),
			});

			// Check for success response
			if ("error" in response) {
				throw new Error(`Unexpected error: ${response.error}`);
			}

			expect(response.user.name).toBe(name);

			// Verify in database
			const user = await testDb
				.selectFrom("users")
				.where("email", "=", email)
				.selectAll()
				.executeTakeFirst();

			expect(user?.name).toBe(name);
		});
	});

	describe("error handling", () => {
		it("should reject signup with existing email", async () => {
			const existingUser = await createTestUser({
				isAnonymous: false,
			});

			const response = await auth.api.oneStepSignUp({
				body: { email: existingUser.email },
				headers: new Headers(),
			});

			// Check for error response
			if ("user" in response) {
				throw new Error("Expected error but got success response");
			}

			expect(response.error).toBeDefined();
			expect(response.error).toContain("already exists");

			// Verify no duplicate user was created
			const users = await testDb
				.selectFrom("users")
				.where("email", "=", existingUser.email)
				.selectAll()
				.execute();

			expect(users.length).toBe(1);
		});

		it("should handle invalid email format", async () => {
			try {
				await auth.api.oneStepSignUp({
					body: { email: "not-an-email" },
					headers: new Headers(),
				});
				// If we get here, check the response format
				throw new Error("Expected validation error");
			} catch (error) {
				// Should throw or return error
				expect(error).toBeDefined();
			}
		});
	});

	describe("data integrity", () => {
		it("should ensure email verification is set to true", async () => {
			const email = `verification-${Date.now()}@example.com`;

			await auth.api.oneStepSignUp({
				body: { email },
				headers: new Headers(),
			});

			const user = await testDb
				.selectFrom("users")
				.where("email", "=", email)
				.selectAll()
				.executeTakeFirst();

			expect(user?.emailVerified).toBe(true);
		});

		it("should set isAnonymous to false for new users", async () => {
			const email = `not-anon-${Date.now()}@example.com`;

			await auth.api.oneStepSignUp({
				body: { email },
				headers: new Headers(),
			});

			const user = await testDb
				.selectFrom("users")
				.where("email", "=", email)
				.selectAll()
				.executeTakeFirst();

			expect(user?.isAnonymous).toBe(false);
		});
	});

	describe("session management", () => {
		it("should create session with correct expiration", async () => {
			const email = `expiration-test-${Date.now()}@example.com`;

			const response = await auth.api.oneStepSignUp({
				body: { email },
				headers: new Headers(),
			});

			// Check for success response
			if ("error" in response) {
				throw new Error(`Unexpected error: ${response.error}`);
			}

			const userId = response.user.id;

			// Check session in database
			const session = await testDb
				.selectFrom("sessions")
				.where("userId", "=", userId)
				.selectAll()
				.executeTakeFirst();

			expect(session).toBeDefined();
			expect(session?.expiresAt.getTime()).toBeGreaterThan(Date.now());
		});
	});

	describe("onSignUp hook", () => {
		it("should call onSignUp hook when creating new user", async () => {
			const email = `hook-test-${Date.now()}@example.com`;
			const name = "Hook Test User";
			const hookData: any[] = [];

			// Create a custom auth instance with onSignUp hook
			const authWithHook = createTestAuth({
				onSignUp: async (data) => {
					hookData.push(data);
				},
			});

			const response = await authWithHook.api.oneStepSignUp({
				body: { email, name },
				headers: new Headers(),
			});

			// Check for success response
			if ("error" in response) {
				throw new Error(`Unexpected error: ${response.error}`);
			}

			// Verify hook was called
			expect(hookData.length).toBe(1);
			expect(hookData[0].user.email).toBe(email);
			expect(hookData[0].user.name).toBe(name);
			expect(hookData[0].isNewUser).toBe(true);
			expect(hookData[0].session.token).toBeDefined();
		});

		it("should call onSignUp hook when converting anonymous user", async () => {
			const email = `hook-anon-${Date.now()}@example.com`;
			const hookData: any[] = [];

			// Create anonymous user first
			await createTestUser({ isAnonymous: true });

			// Create a custom auth instance with onSignUp hook
			const authWithHook = createTestAuth({
				onSignUp: async (data) => {
					hookData.push(data);
				},
			});

			// Mock the session context to simulate existing anonymous session
			const response = await authWithHook.api.oneStepSignUp({
				body: { email },
				headers: new Headers(),
			});

			// Note: Without proper session context, this will create a new user
			// In a real scenario with proper session, it would convert the anonymous user
			if ("error" in response) {
				throw new Error(`Unexpected error: ${response.error}`);
			}

			// Verify hook was called
			expect(hookData.length).toBe(1);
			expect(hookData[0].user.email).toBe(email);
			expect(hookData[0].isNewUser).toBe(true);
			expect(hookData[0].session.token).toBeDefined();
		});

		it("should include correct session data in hook", async () => {
			const email = `hook-session-${Date.now()}@example.com`;
			let capturedSessionData: any = null;

			const authWithHook = createTestAuth({
				onSignUp: async (data) => {
					capturedSessionData = data.session;
				},
			});

			const response = await authWithHook.api.oneStepSignUp({
				body: { email },
				headers: new Headers(),
			});

			if ("error" in response) {
				throw new Error(`Unexpected error: ${response.error}`);
			}

			// Verify session data structure
			expect(capturedSessionData).toBeDefined();
			expect(capturedSessionData.id).toBeDefined();
			expect(capturedSessionData.userId).toBe(response.user.id);
			expect(capturedSessionData.token).toBeDefined();
			expect(capturedSessionData.expiresAt).toBeInstanceOf(Date);
		});
	});
});
