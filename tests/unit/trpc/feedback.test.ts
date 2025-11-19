// Import the mocked function
import { getRequestHeaders } from "@tanstack/react-start/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { toError } from "../../../src/lib/errors";
import { feedbackRouter } from "../../../src/trpc/feedback";
import { createTestSession, createTestUser } from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { testDb } from "../../db/test-db";
import { mockSession } from "./utils";

const mockGetHeaders = vi.mocked(getRequestHeaders);

// Mock Loops transactional email
vi.mock("../../../src/lib/loops", () => ({
	sendLoopsTransactionalEmail: vi.fn().mockResolvedValue(undefined),
}));

describe("Feedback tRPC Router", () => {
	beforeAll(async () => {
		await setupTestDatabase();

		// Set environment variable for Loops template
		process.env.LOOPS_FEEDBACK_TEMPLATE_ID = "test-template-id";
	});

	beforeEach(async () => {
		vi.clearAllMocks();

		// Set default mock headers
		mockGetHeaders.mockReturnValue(new Headers({}));
	});

	describe("sendFeedback mutation", () => {
		it("should require authentication", async () => {
			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(null); // No session

			const caller = feedbackRouter.createCaller({});

			await expect(caller.sendFeedback({ message: "Test" })).rejects.toThrow(
				"UNAUTHORIZED",
			);
		});

		it("should reject anonymous users", async () => {
			const anonymousUser = await createTestUser({ isAnonymous: true });
			const anonymousUserSession = await createTestSession(anonymousUser);

			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(
				mockSession(anonymousUserSession, anonymousUser),
			);

			const caller = feedbackRouter.createCaller({});

			await expect(caller.sendFeedback({ message: "Test" })).rejects.toThrow(
				"Anonymous users cannot send feedback",
			);
		});

		it("should validate message length - minimum", async () => {
			const testUser = await createTestUser({ isAnonymous: false });
			const testUserSession = await createTestSession(testUser);
			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(testUserSession, testUser));

			const caller = feedbackRouter.createCaller({});

			await expect(caller.sendFeedback({ message: "" })).rejects.toThrow(
				"Message is required",
			);
		});

		it("should validate message length - maximum", async () => {
			const testUser = await createTestUser({ isAnonymous: false });
			const testUserSession = await createTestSession(testUser);
			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(testUserSession, testUser));

			const caller = feedbackRouter.createCaller({});
			const longMessage = "a".repeat(1001);

			await expect(
				caller.sendFeedback({ message: longMessage }),
			).rejects.toThrow("Message must be less than 1000 characters");
		});

		it("should block second feedback within 1 minute from same user", async () => {
			const testUser = await createTestUser({ isAnonymous: false });
			const testUserSession = await createTestSession(testUser);
			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(testUserSession, testUser));

			const caller = feedbackRouter.createCaller({});

			// Add a rate limit entry manually for this user
			await testDb
				.insertInto("magicLinkRequests")
				.values({
					email: `feedback@user:${testUser.id}`,
					ipAddress: "192.168.1.1",
				})
				.execute();

			// Second submission should be blocked
			await expect(
				caller.sendFeedback({ message: "Second feedback" }),
			).rejects.toThrow(
				/Please wait \d+ seconds before sending another feedback/,
			);
		});

		it("should allow feedback from different users", async () => {
			const testUser = await createTestUser({ isAnonymous: false });

			// Create a second user
			const testUser2 = await createTestUser({ isAnonymous: false });
			const testUser2Session = await createTestSession(testUser2);

			// Add a rate limit entry for user1
			await testDb
				.insertInto("magicLinkRequests")
				.values({
					email: `feedback@user:${testUser.id}`,
					ipAddress: "192.168.1.1",
				})
				.execute();

			// Mock user2 session
			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(
				mockSession(testUser2Session, testUser2),
			);

			const caller2 = feedbackRouter.createCaller({});

			// User2 should be allowed
			const result = await caller2.sendFeedback({
				message: "Feedback from user2",
			});
			expect(result).toEqual({
				success: true,
				message: "Feedback sent successfully!",
			});
		});

		it("should allow feedback after rate limit window expires", async () => {
			const testUser = await createTestUser({ isAnonymous: false });
			const testUserSession = await createTestSession(testUser);
			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(testUserSession, testUser));

			const caller = feedbackRouter.createCaller({});

			// Add a rate limit entry from 61 seconds ago for this user
			const sixtyOneSecondsAgo = new Date(Date.now() - 61000);
			await testDb
				.insertInto("magicLinkRequests")
				.values({
					email: `feedback@user:${testUser.id}`,
					ipAddress: "192.168.1.1",
					createdAt: sixtyOneSecondsAgo,
				})
				.execute();

			// Should be allowed now
			const result = await caller.sendFeedback({
				message: "Second feedback after timeout",
			});
			expect(result).toEqual({
				success: true,
				message: "Feedback sent successfully!",
			});
		});

		it("should calculate remaining seconds correctly", async () => {
			const testUser = await createTestUser({ isAnonymous: false });
			const testUserSession = await createTestSession(testUser);
			const { auth } = await import("../../../src/lib/auth");
			const mockGetSession = vi.mocked(auth.api.getSession);
			mockGetSession.mockResolvedValue(mockSession(testUserSession, testUser));

			const caller = feedbackRouter.createCaller({});

			// Add a rate limit entry from 30 seconds ago for this user
			const thirtySecondsAgo = new Date(Date.now() - 30000);
			await testDb
				.insertInto("magicLinkRequests")
				.values({
					email: `feedback@user:${testUser.id}`,
					ipAddress: "192.168.1.1",
					createdAt: thirtySecondsAgo,
				})
				.execute();

			// Second submission should show approximately 30 seconds remaining
			try {
				await caller.sendFeedback({ message: "Second feedback" });
				expect.fail("Should have thrown rate limit error");
			} catch (error) {
				const errorInstance = toError(error);
				expect(errorInstance.message).toMatch(/Please wait \d+ seconds/);
				// Should be around 30 seconds, but allow some variance for test timing
				const match = errorInstance.message.match(/Please wait (\d+) seconds/);
				const remainingSeconds = Number.parseInt(match?.[1] || "0", 10);
				expect(remainingSeconds).toBeGreaterThanOrEqual(25);
				expect(remainingSeconds).toBeLessThanOrEqual(35);
			}
		});
	});
});
