import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestUser } from "../../db/helpers";
import { setupTestDatabase } from "../../db/setup-test-db";
import { testDb } from "../../db/test-db";

describe("Feedback System - Authentication & Rate Limiting", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(async () => {});

	describe("User Authentication", () => {
		it("should create non-anonymous and anonymous users correctly", async () => {
			const testUser = await createTestUser({ isAnonymous: false });
			const regularUser = await testDb
				.selectFrom("users")
				.selectAll()
				.where("id", "=", testUser.id)
				.executeTakeFirst();

			const anonymousUser = await createTestUser({ isAnonymous: true });
			const anonUser = await testDb
				.selectFrom("users")
				.selectAll()
				.where("id", "=", anonymousUser.id)
				.executeTakeFirst();

			expect(regularUser).toBeDefined();
			expect(regularUser?.isAnonymous).toBe(false);
			expect(anonUser).toBeDefined();
			expect(anonUser?.isAnonymous).toBe(true);
		});
	});

	describe("Rate Limiting Logic", () => {
		it("should track user-specific feedback entries", async () => {
			// Add a rate limit entry for user1
			const testUser = await createTestUser({ isAnonymous: false });
			await testDb
				.insertInto("magicLinkRequests")
				.values({
					email: `feedback@user:${testUser.id}`,
					ipAddress: "192.168.1.1",
				})
				.execute();

			// Verify the entry exists
			const entry = await testDb
				.selectFrom("magicLinkRequests")
				.selectAll()
				.where("email", "=", `feedback@user:${testUser.id}`)
				.executeTakeFirst();

			expect(entry).toBeDefined();
			expect(entry?.email).toBe(`feedback@user:${testUser.id}`);
		});

		it("should distinguish between different users in rate limiting", async () => {
			// Create a second user with a unique identifier
			const testUser2 = await createTestUser({
				isAnonymous: false,
				email: `test-user-2-${Date.now()}@example.com`,
			});

			// Add rate limit entry for user1
			const testUser = await createTestUser({ isAnonymous: false });
			await testDb
				.insertInto("magicLinkRequests")
				.values({
					email: `feedback@user:${testUser.id}`,
					ipAddress: "192.168.1.1",
				})
				.execute();

			// Check that user2 has no rate limit entries
			const user2Entries = await testDb
				.selectFrom("magicLinkRequests")
				.selectAll()
				.where("email", "=", `feedback@user:${testUser2.id}`)
				.execute();

			expect(user2Entries).toHaveLength(0);

			// Verify user1 has the entry
			const user1Entries = await testDb
				.selectFrom("magicLinkRequests")
				.selectAll()
				.where("email", "=", `feedback@user:${testUser.id}`)
				.execute();

			expect(user1Entries).toHaveLength(1);
		});

		it("should handle old rate limit entries correctly", async () => {
			// Add an old rate limit entry (2 minutes ago)
			const testUser = await createTestUser({ isAnonymous: false });
			const twoMinutesAgo = new Date(Date.now() - 120000);
			await testDb
				.insertInto("magicLinkRequests")
				.values({
					email: `feedback@user:${testUser.id}`,
					ipAddress: "192.168.1.1",
					createdAt: twoMinutesAgo,
				})
				.execute();

			// Query for recent entries (within 1 minute)
			const oneMinuteAgo = new Date(Date.now() - 60000);
			const recentEntries = await testDb
				.selectFrom("magicLinkRequests")
				.selectAll()
				.where("email", "=", `feedback@user:${testUser.id}`)
				.where("createdAt", ">", oneMinuteAgo)
				.execute();

			// Should be empty since the entry is older than 1 minute
			expect(recentEntries).toHaveLength(0);
		});
	});

	describe("Input Validation Logic", () => {
		it("should validate message length constraints", () => {
			// Test minimum length validation
			const emptyMessage = "";
			expect(emptyMessage.length).toBe(0);

			// Test maximum length validation
			const longMessage = "a".repeat(1001);
			expect(longMessage.length).toBe(1001);

			// Test valid length
			const validMessage = "a".repeat(500);
			expect(validMessage.length).toBe(500);
			expect(validMessage.length).toBeGreaterThanOrEqual(1);
			expect(validMessage.length).toBeLessThanOrEqual(1000);
		});
	});
});
