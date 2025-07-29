import { beforeEach, describe, expect, it, vi } from "vitest";
import { toUser } from "../../../src/lib/auth";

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
