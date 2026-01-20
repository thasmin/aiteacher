// @vitest-environment happy-dom

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import useMagicLinkRateLimiter, {
	COOLDOWN_PERIOD_MS,
	calculateCooldownRemaining,
	checkRateLimitStatus,
	getLastSentTime,
	LAST_SENT_TIME_KEY,
	RateLimitStatus,
	recordSentTime,
	validateEmail,
} from "./useMagicLinkRateLimiter";

// Mock notifyBugsnag to prevent errors during record time tests
vi.mock("../../../postgres/utils", () => ({
	notifyBugsnag: vi.fn(),
}));

// Mock authClient
vi.mock("../authClient", () => ({
	authClient: {
		signIn: {
			magicLink: vi.fn(),
		},
	},
}));

describe("useMagicLinkRateLimiter - exported functions", () => {
	beforeEach(() => {
		localStorage.clear();
		vi.clearAllMocks();
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	describe("getLastSentTime", () => {
		it("should return 0 when no time has been recorded", () => {
			localStorage.clear();
			const result = getLastSentTime();
			expect(result).toBe(0);
		});

		it("should return the stored timestamp", () => {
			const now = Date.now();
			localStorage.setItem(LAST_SENT_TIME_KEY, now.toString());

			const result = getLastSentTime();
			expect(result).toBe(now);
		});

		it("should return 0 when localStorage value is corrupted", () => {
			localStorage.setItem(LAST_SENT_TIME_KEY, "not-a-number");

			const result = getLastSentTime();
			expect(result).toBe(0);
		});

		it("should handle localStorage access errors gracefully", () => {
			const getSpy = vi
				.spyOn(Storage.prototype, "getItem")
				.mockImplementation(() => {
					throw new Error("Storage error");
				});

			const result = getLastSentTime();
			expect(result).toBe(0);

			getSpy.mockRestore();
		});
	});

	describe("recordSentTime", () => {
		it("should store current time in localStorage", () => {
			const now = Date.now();
			vi.setSystemTime(now);

			recordSentTime();

			const stored = localStorage.getItem(LAST_SENT_TIME_KEY);
			expect(stored).toBe(now.toString());
		});

		it("should update the stored time on multiple calls", () => {
			vi.setSystemTime(1000);
			recordSentTime();
			let stored = localStorage.getItem(LAST_SENT_TIME_KEY);
			expect(stored).toBe("1000");

			vi.setSystemTime(2000);
			recordSentTime();
			stored = localStorage.getItem(LAST_SENT_TIME_KEY);
			expect(stored).toBe("2000");
		});

		it("should handle localStorage write errors silently", () => {
			const setSpy = vi
				.spyOn(Storage.prototype, "setItem")
				.mockImplementation(() => {
					throw new Error("QuotaExceededError");
				});

			// Should not throw
			expect(() => recordSentTime()).not.toThrow();

			setSpy.mockRestore();
		});
	});

	describe("calculateCooldownRemaining", () => {
		it("should return 0 when no previous send time exists", () => {
			localStorage.clear();
			const result = calculateCooldownRemaining();
			expect(result).toBe(0);
		});

		it("should return 0 when cooldown period has expired", () => {
			const now = Date.now();
			const expiredTime = now - (COOLDOWN_PERIOD_MS + 5000);
			localStorage.setItem(LAST_SENT_TIME_KEY, expiredTime.toString());

			vi.setSystemTime(now);

			const result = calculateCooldownRemaining();
			expect(result).toBe(0);
		});

		it("should return remaining milliseconds during cooldown", () => {
			const now = Date.now();
			const lastSentTime = now - 10000; // 10 seconds ago
			localStorage.setItem(LAST_SENT_TIME_KEY, lastSentTime.toString());

			vi.setSystemTime(now);

			const result = calculateCooldownRemaining();
			expect(result).toBeGreaterThan(0);
			expect(result).toBeLessThanOrEqual(COOLDOWN_PERIOD_MS);
			expect(result).toBe(COOLDOWN_PERIOD_MS - 10000);
		});

		it("should decrease as time advances", () => {
			const startTime = Date.now();
			localStorage.setItem(LAST_SENT_TIME_KEY, startTime.toString());

			vi.setSystemTime(startTime);
			const cooldown1 = calculateCooldownRemaining();

			vi.setSystemTime(startTime + 5000);
			const cooldown2 = calculateCooldownRemaining();

			expect(cooldown2).toBeLessThan(cooldown1);
		});

		it("should never return negative values", () => {
			const now = Date.now();
			localStorage.setItem(
				LAST_SENT_TIME_KEY,
				(now - COOLDOWN_PERIOD_MS - 10000).toString(),
			);

			vi.setSystemTime(now);

			const result = calculateCooldownRemaining();
			expect(result).toBeGreaterThanOrEqual(0);
		});
	});

	describe("validateEmail", () => {
		it("should accept valid email addresses", () => {
			const validEmails = [
				"user@example.com",
				"user.name@example.com",
				"user+tag@example.co.uk",
				"user123@test-domain.org",
				"a@b.io",
			];

			validEmails.forEach((email) => {
				expect(validateEmail(email)).toBe(true);
			});
		});

		it("should reject invalid email addresses", () => {
			const invalidEmails = [
				"",
				"invalid",
				"user@",
				"@example.com",
				"user @example.com",
				"user@.com",
				"user@example",
			];

			invalidEmails.forEach((email) => {
				expect(validateEmail(email)).toBe(false);
			});
		});

		it("should reject empty string", () => {
			expect(validateEmail("")).toBe(false);
		});
	});

	describe("checkRateLimitStatus", () => {
		it("should return SUCCESS when cooldown is 0", () => {
			const result = checkRateLimitStatus(0);

			expect(result.status).toBe(RateLimitStatus.SUCCESS);
			expect(result.message).toBe("Rate limit check passed");
		});

		it("should return COOLDOWN when cooldown is greater than 0", () => {
			const result = checkRateLimitStatus(15000);

			expect(result.status).toBe(RateLimitStatus.COOLDOWN);
			expect(result.message).toContain("Please wait");
			expect(result.message).toContain("15 seconds");
		});

		it("should calculate correct seconds remaining", () => {
			const testCases = [
				{ cooldown: 1000, expectedSeconds: 1 },
				{ cooldown: 5500, expectedSeconds: 6 },
				{ cooldown: 15000, expectedSeconds: 15 },
				{ cooldown: 30000, expectedSeconds: 30 },
			];

			testCases.forEach(({ cooldown, expectedSeconds }) => {
				const result = checkRateLimitStatus(cooldown);
				expect(result.message).toContain(`${expectedSeconds} seconds`);
			});
		});

		it("should round up seconds remaining", () => {
			const result = checkRateLimitStatus(5100);
			expect(result.message).toContain("6 seconds");
		});

		it("should include descriptive message in cooldown status", () => {
			const result = checkRateLimitStatus(10000);

			expect(result.message).toContain("Please wait");
			expect(result.message).toContain("before requesting another magic link");
		});
	});

	describe("Integration scenarios", () => {
		it("should track cooldown through a complete send cycle", () => {
			localStorage.clear();
			const now = Date.now();
			vi.setSystemTime(now);

			// No cooldown initially
			expect(calculateCooldownRemaining()).toBe(0);

			// Record a send
			recordSentTime();

			// Cooldown should be active
			const cooldown = calculateCooldownRemaining();
			expect(cooldown).toBeGreaterThan(0);

			// Status should reflect cooldown
			const status = checkRateLimitStatus(cooldown);
			expect(status.status).toBe(RateLimitStatus.COOLDOWN);
		});

		it("should allow multiple rapid rejections during cooldown", () => {
			const now = Date.now();
			localStorage.setItem(LAST_SENT_TIME_KEY, (now - 5000).toString());
			vi.setSystemTime(now);

			// First check
			const cooldown1 = calculateCooldownRemaining();
			const status1 = checkRateLimitStatus(cooldown1);
			expect(status1.status).toBe(RateLimitStatus.COOLDOWN);

			// Second check (no time passed in fake timers)
			const cooldown2 = calculateCooldownRemaining();
			const status2 = checkRateLimitStatus(cooldown2);
			expect(status2.status).toBe(RateLimitStatus.COOLDOWN);
			expect(status2.message).toBe(status1.message);
		});

		it("should transition from cooldown to success after expiration", () => {
			const now = Date.now();
			localStorage.setItem(LAST_SENT_TIME_KEY, (now - 5000).toString());
			vi.setSystemTime(now);

			// Within cooldown
			let cooldown = calculateCooldownRemaining();
			expect(checkRateLimitStatus(cooldown).status).toBe(
				RateLimitStatus.COOLDOWN,
			);

			// After cooldown expires
			vi.setSystemTime(now + COOLDOWN_PERIOD_MS + 1000);
			cooldown = calculateCooldownRemaining();
			expect(checkRateLimitStatus(cooldown).status).toBe(
				RateLimitStatus.SUCCESS,
			);
		});

		it("should validate email before checking rate limit in real flow", () => {
			// Invalid email should fail regardless of cooldown state
			localStorage.setItem(LAST_SENT_TIME_KEY, Date.now().toString());

			const isValidEmail = validateEmail("invalid-email");
			expect(isValidEmail).toBe(false);

			// Valid email during cooldown should fail on rate limit
			const cooldown = calculateCooldownRemaining();
			const isValidEmail2 = validateEmail("test@example.com");
			expect(isValidEmail2).toBe(true);
			const status = checkRateLimitStatus(cooldown);
			expect(status.status).toBe(RateLimitStatus.COOLDOWN);
		});
	});

	describe("Constants", () => {
		it("should have correct cooldown period", () => {
			expect(COOLDOWN_PERIOD_MS).toBe(30000);
		});

		it("should have correct localStorage key", () => {
			expect(LAST_SENT_TIME_KEY).toBe("magic_link_last_sent_time");
		});
	});
});

describe("useMagicLinkRateLimiter - hook behavior", () => {
	beforeEach(() => {
		localStorage.clear();
		vi.clearAllMocks();
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	describe("Initial state", () => {
		it("should initialize with no cooldown when no previous send exists", () => {
			const { result } = renderHook(() => useMagicLinkRateLimiter());

			expect(result.current.cooldownRemaining).toBe(0);
			expect(result.current.isCoolingDown).toBe(false);
		});

		it("should initialize with cooldown when previous send is recent", () => {
			const now = Date.now();
			localStorage.setItem(LAST_SENT_TIME_KEY, (now - 10000).toString());
			vi.setSystemTime(now);

			const { result } = renderHook(() => useMagicLinkRateLimiter());

			expect(result.current.cooldownRemaining).toBeGreaterThan(0);
			expect(result.current.isCoolingDown).toBe(true);
		});

		it("should initialize with no cooldown when previous send has expired", () => {
			const now = Date.now();
			localStorage.setItem(
				LAST_SENT_TIME_KEY,
				(now - COOLDOWN_PERIOD_MS - 5000).toString(),
			);
			vi.setSystemTime(now);

			const { result } = renderHook(() => useMagicLinkRateLimiter());

			expect(result.current.cooldownRemaining).toBe(0);
			expect(result.current.isCoolingDown).toBe(false);
		});
	});

	describe("Timer behavior", () => {
		it("should update cooldownRemaining over time", async () => {
			const now = Date.now();
			localStorage.setItem(LAST_SENT_TIME_KEY, now.toString());
			vi.setSystemTime(now);

			const { result } = renderHook(() => useMagicLinkRateLimiter());

			const initialCooldown = result.current.cooldownRemaining;
			expect(initialCooldown).toBeGreaterThan(0);

			// Advance system time and advance timers
			vi.setSystemTime(now + 1000);
			await act(async () => {
				await vi.advanceTimersByTimeAsync(1000);
			});

			expect(result.current.cooldownRemaining).toBeLessThan(initialCooldown);
		});

		it("should countdown to 0 and set isCoolingDown to false", async () => {
			const now = Date.now();
			// Set last sent time to be 1 second before cooldown expires
			localStorage.setItem(
				LAST_SENT_TIME_KEY,
				(now - COOLDOWN_PERIOD_MS + 1000).toString(),
			);
			vi.setSystemTime(now);

			const { result } = renderHook(() => useMagicLinkRateLimiter());

			expect(result.current.isCoolingDown).toBe(true);

			// Advance past the remaining cooldown
			vi.setSystemTime(now + 2000);
			await act(async () => {
				await vi.advanceTimersByTimeAsync(2000);
			});

			expect(result.current.cooldownRemaining).toBe(0);
			expect(result.current.isCoolingDown).toBe(false);
		});

		it("should update every 250ms when cooling down", async () => {
			const now = Date.now();
			localStorage.setItem(LAST_SENT_TIME_KEY, now.toString());
			vi.setSystemTime(now);

			const { result } = renderHook(() => useMagicLinkRateLimiter());

			const updates: number[] = [result.current.cooldownRemaining];

			// Advance time in 250ms increments
			for (let i = 0; i < 4; i++) {
				vi.setSystemTime(now + (i + 1) * 250);
				await act(async () => {
					await vi.advanceTimersByTimeAsync(250);
				});
				updates.push(result.current.cooldownRemaining);
			}

			// Should have captured multiple different values showing countdown
			const uniqueValues = new Set(updates);
			expect(uniqueValues.size).toBeGreaterThan(1);
		});

		it("should not run timer when cooldown is 0", () => {
			localStorage.clear();

			const { result } = renderHook(() => useMagicLinkRateLimiter());

			expect(result.current.cooldownRemaining).toBe(0);

			// Advance time
			act(() => {
				vi.advanceTimersByTime(5000);
			});

			// Should still be 0
			expect(result.current.cooldownRemaining).toBe(0);
		});

		it("should clean up timer on unmount", () => {
			const now = Date.now();
			localStorage.setItem(LAST_SENT_TIME_KEY, now.toString());
			vi.setSystemTime(now);

			const { unmount } = renderHook(() => useMagicLinkRateLimiter());

			const timerCount = vi.getTimerCount();
			expect(timerCount).toBeGreaterThan(0);

			unmount();

			// After unmount, timers should be cleared
			expect(vi.getTimerCount()).toBe(0);
		});
	});

	describe("sendMagicLink", () => {
		it("should reject invalid email", async () => {
			const { result } = renderHook(() => useMagicLinkRateLimiter());

			const response = await result.current.sendMagicLink(
				"invalid-email",
				"http://localhost",
			);

			expect(response.success).toBe(false);
			expect(response.message).toContain("valid email address");
		});

		it("should reject when cooldown is active", async () => {
			const now = Date.now();
			localStorage.setItem(LAST_SENT_TIME_KEY, (now - 5000).toString());
			vi.setSystemTime(now);

			const { result } = renderHook(() => useMagicLinkRateLimiter());

			const response = await result.current.sendMagicLink(
				"test@example.com",
				"http://localhost",
			);

			expect(response.success).toBe(false);
			expect(response.message).toContain("Please wait");
		});

		it("should call authClient.signIn.magicLink with correct parameters", async () => {
			const { authClient } = await import("../authClient");
			const mockMagicLink = vi.mocked(authClient.signIn.magicLink);
			mockMagicLink.mockResolvedValue({ error: null });

			const { result } = renderHook(() => useMagicLinkRateLimiter());

			await act(async () => {
				await result.current.sendMagicLink(
					"user@example.com",
					"http://localhost/callback",
				);
			});

			expect(mockMagicLink).toHaveBeenCalledWith({
				email: "user@example.com",
				callbackURL: "http://localhost/callback",
			});
		});

		it("should return success when authClient succeeds", async () => {
			const { authClient } = await import("../authClient");
			const mockMagicLink = vi.mocked(authClient.signIn.magicLink);
			mockMagicLink.mockResolvedValue({ error: null });

			const { result } = renderHook(() => useMagicLinkRateLimiter());

			const response = await act(async () => {
				return await result.current.sendMagicLink(
					"user@example.com",
					"http://localhost",
				);
			});

			expect(response.success).toBe(true);
			expect(response.message).toContain("Magic link sent");
		});

		it("should record sent time on success", async () => {
			const { authClient } = await import("../authClient");
			const mockMagicLink = vi.mocked(authClient.signIn.magicLink);
			mockMagicLink.mockResolvedValue({ error: null });

			const now = Date.now();
			vi.setSystemTime(now);

			const { result } = renderHook(() => useMagicLinkRateLimiter());

			await act(async () => {
				await result.current.sendMagicLink(
					"user@example.com",
					"http://localhost",
				);
			});

			const stored = localStorage.getItem(LAST_SENT_TIME_KEY);
			expect(stored).toBe(now.toString());
		});

		it("should set cooldown on success", async () => {
			const { authClient } = await import("../authClient");
			const mockMagicLink = vi.mocked(authClient.signIn.magicLink);
			mockMagicLink.mockResolvedValue({ error: null });

			const { result } = renderHook(() => useMagicLinkRateLimiter());

			expect(result.current.cooldownRemaining).toBe(0);

			await act(async () => {
				await result.current.sendMagicLink(
					"user@example.com",
					"http://localhost",
				);
			});

			expect(result.current.cooldownRemaining).toBe(COOLDOWN_PERIOD_MS);
			expect(result.current.isCoolingDown).toBe(true);
		});

		it("should handle authClient error response", async () => {
			const { authClient } = await import("../authClient");
			const mockMagicLink = vi.mocked(authClient.signIn.magicLink);
			mockMagicLink.mockResolvedValue({
				error: { message: "Server error" },
			});

			const { result } = renderHook(() => useMagicLinkRateLimiter());

			const response = await act(async () => {
				return await result.current.sendMagicLink(
					"user@example.com",
					"http://localhost",
				);
			});

			expect(response.success).toBe(false);
			expect(response.message).toContain("error sending the magic link");
		});

		it("should handle authClient exception", async () => {
			const { authClient } = await import("../authClient");
			const mockMagicLink = vi.mocked(authClient.signIn.magicLink);
			mockMagicLink.mockRejectedValue(new Error("Network error"));

			const { result } = renderHook(() => useMagicLinkRateLimiter());

			const response = await act(async () => {
				return await result.current.sendMagicLink(
					"user@example.com",
					"http://localhost",
				);
			});

			expect(response.success).toBe(false);
			expect(response.message).toContain("error sending the magic link");
		});

		it("should notify Bugsnag on exception", async () => {
			const { notifyBugsnag } = await import("../../../postgres/utils");
			const { authClient } = await import("../authClient");
			const mockMagicLink = vi.mocked(authClient.signIn.magicLink);
			const error = new Error("Network error");
			mockMagicLink.mockRejectedValue(error);

			const { result } = renderHook(() => useMagicLinkRateLimiter());

			await act(async () => {
				await result.current.sendMagicLink(
					"user@example.com",
					"http://localhost",
				);
			});

			expect(notifyBugsnag).toHaveBeenCalledWith(
				"Error sending magic link",
				error,
			);
		});

		it("should not record sent time on failure", async () => {
			const { authClient } = await import("../authClient");
			const mockMagicLink = vi.mocked(authClient.signIn.magicLink);
			mockMagicLink.mockRejectedValue(new Error("Network error"));

			localStorage.clear();

			const { result } = renderHook(() => useMagicLinkRateLimiter());

			await act(async () => {
				await result.current.sendMagicLink(
					"user@example.com",
					"http://localhost",
				);
			});

			const stored = localStorage.getItem(LAST_SENT_TIME_KEY);
			expect(stored).toBeNull();
		});

		it("should not set cooldown on failure", async () => {
			const { authClient } = await import("../authClient");
			const mockMagicLink = vi.mocked(authClient.signIn.magicLink);
			mockMagicLink.mockRejectedValue(new Error("Network error"));

			const { result } = renderHook(() => useMagicLinkRateLimiter());

			expect(result.current.cooldownRemaining).toBe(0);

			await act(async () => {
				await result.current.sendMagicLink(
					"user@example.com",
					"http://localhost",
				);
			});

			expect(result.current.cooldownRemaining).toBe(0);
			expect(result.current.isCoolingDown).toBe(false);
		});
	});

	describe("Error handling - localStorage", () => {
		it("should handle localStorage.getItem failure during initialization", () => {
			const getSpy = vi
				.spyOn(Storage.prototype, "getItem")
				.mockImplementation(() => {
					throw new Error("Storage error");
				});

			const { result } = renderHook(() => useMagicLinkRateLimiter());

			// Should fall back to 0 cooldown
			expect(result.current.cooldownRemaining).toBe(0);
			expect(result.current.isCoolingDown).toBe(false);

			getSpy.mockRestore();
		});

		it("should handle localStorage.setItem failure during send", async () => {
			const { authClient } = await import("../authClient");
			const mockMagicLink = vi.mocked(authClient.signIn.magicLink);
			mockMagicLink.mockResolvedValue({ error: null });

			const setSpy = vi
				.spyOn(Storage.prototype, "setItem")
				.mockImplementation(() => {
					throw new Error("QuotaExceededError");
				});

			const { result } = renderHook(() => useMagicLinkRateLimiter());

			// Should still succeed despite localStorage failure
			await act(async () => {
				const response = await result.current.sendMagicLink(
					"user@example.com",
					"http://localhost",
				);
				expect(response.success).toBe(true);
			});

			// The key test: operation succeeded despite storage error
			expect(result.current.isCoolingDown).toBe(true);

			setSpy.mockRestore();
		});
	});

	describe("Integration - full cooldown cycle", () => {
		it("should complete a full send-cooldown-send cycle", async () => {
			const { authClient } = await import("../authClient");
			const mockMagicLink = vi.mocked(authClient.signIn.magicLink);
			mockMagicLink.mockResolvedValue({ error: null });

			const now = Date.now();
			vi.setSystemTime(now);

			const { result } = renderHook(() => useMagicLinkRateLimiter());

			// Initial send should succeed
			let response1: { success: boolean; message: string } | undefined;
			await act(async () => {
				response1 = await result.current.sendMagicLink(
					"user@example.com",
					"http://localhost",
				);
			});
			expect(response1?.success).toBe(true);
			expect(result.current.isCoolingDown).toBe(true);

			// Immediate retry should fail
			const response2 = await result.current.sendMagicLink(
				"user@example.com",
				"http://localhost",
			);
			expect(response2.success).toBe(false);

			// Advance past cooldown
			vi.setSystemTime(now + COOLDOWN_PERIOD_MS + 1000);
			await act(async () => {
				await vi.advanceTimersByTimeAsync(COOLDOWN_PERIOD_MS + 1000);
			});

			expect(result.current.isCoolingDown).toBe(false);

			// Should be able to send again
			const response3 = await result.current.sendMagicLink(
				"user@example.com",
				"http://localhost",
			);
			expect(response3.success).toBe(true);
		});
	});
});
