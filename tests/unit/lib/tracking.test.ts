import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Mock TanStack Start server functions
vi.mock("@tanstack/react-start/server", () => ({
	getRequestHeader: vi.fn(() => "Mozilla/5.0"),
	getRequestIP: vi.fn(() => "192.168.1.1"),
}));

// Mock Bugsnag
vi.mock("../../../postgres/utils", () => ({
	notifyBugsnag: vi.fn(),
	toError: vi.fn((error) => error),
}));

// Mock the facebook-nodejs-business-sdk module
const mockExecute = vi.fn();
const mockSetEvents = vi.fn().mockReturnThis();
const mockSetEventName = vi.fn().mockReturnThis();
const mockSetEventTime = vi.fn().mockReturnThis();
const mockSetUserData = vi.fn().mockReturnThis();
const mockSetActionSource = vi.fn().mockReturnThis();
const mockSetEventSourceUrl = vi.fn().mockReturnThis();
const mockSetEventId = vi.fn().mockReturnThis();
const mockSetEmail = vi.fn().mockReturnThis();

vi.mock("facebook-nodejs-business-sdk", () => {
	class MockEventRequest {
		constructor(
			public accessToken: string,
			public pixelId: string,
		) {}
		setEvents = mockSetEvents;
		execute = mockExecute;
	}

	class MockServerEvent {
		setEventName = mockSetEventName;
		setEventTime = mockSetEventTime;
		setUserData = mockSetUserData;
		setActionSource = mockSetActionSource;
		setEventSourceUrl = mockSetEventSourceUrl;
		setEventId = mockSetEventId;
	}

	class MockUserData {
		setEmail = mockSetEmail;
		setClientIpAddress = vi.fn().mockReturnThis();
		setClientUserAgent = vi.fn().mockReturnThis();
	}

	return {
		EventRequest: MockEventRequest,
		ServerEvent: MockServerEvent,
		UserData: MockUserData,
	};
});

import { notifyBugsnag } from "../../../postgres/utils";
import { trackFbServerEvent } from "../../../src/lib/serverTracking";

describe("trackFbServerEvent", () => {
	let originalEnv: NodeJS.ProcessEnv;

	beforeEach(() => {
		// Save original environment
		originalEnv = { ...process.env };

		// Reset all mocks
		vi.clearAllMocks();
		mockExecute.mockResolvedValue({});

		// Set default environment variables
		process.env.FB_CONVERSIONS_ACCESS_TOKEN = "access-token";
		process.env.FB_CONVERSIONS_PIXEL_ID = "pixel-id";
	});

	afterEach(() => {
		// Restore original environment
		process.env = originalEnv;
	});

	describe("environment checks", () => {
		it("should skip tracking in non-production environment", async () => {
			process.env.NODE_ENV = "development";
			process.env.FB_CONVERSIONS_ACCESS_TOKEN = "test-token";

			await trackFbServerEvent({
				eventName: "CompleteRegistration",
				email: "test@example.com",
			});

			expect(mockExecute).not.toHaveBeenCalled();
		});

		it("should skip tracking in test environment", async () => {
			process.env.NODE_ENV = "test";
			process.env.FB_CONVERSIONS_ACCESS_TOKEN = "test-token";

			await trackFbServerEvent({
				eventName: "CompleteRegistration",
				email: "test@example.com",
			});

			expect(mockExecute).not.toHaveBeenCalled();
		});

		it("should track in production environment", async () => {
			process.env.NODE_ENV = "production";
			process.env.FB_CONVERSIONS_ACCESS_TOKEN = "test-token";

			await trackFbServerEvent({
				eventName: "CompleteRegistration",
				email: "test@example.com",
			});

			expect(mockExecute).toHaveBeenCalled();
		});
	});

	describe("access token handling", () => {
		it("should skip tracking when access token is missing", async () => {
			process.env.NODE_ENV = "production";
			delete process.env.FB_CONVERSIONS_ACCESS_TOKEN;

			await trackFbServerEvent({
				eventName: "CompleteRegistration",
				email: "test@example.com",
			});

			expect(mockExecute).not.toHaveBeenCalled();
		});

		it("should track when access token is present", async () => {
			process.env.NODE_ENV = "production";
			process.env.FB_CONVERSIONS_ACCESS_TOKEN = "test-token";

			await trackFbServerEvent({
				eventName: "CompleteRegistration",
				email: "test@example.com",
			});

			// Verify execute was called, which means the event was sent
			expect(mockExecute).toHaveBeenCalled();
		});
	});

	describe("event construction", () => {
		beforeEach(() => {
			process.env.NODE_ENV = "production";
			process.env.FB_CONVERSIONS_ACCESS_TOKEN = "test-token";
		});

		it("should set event name correctly", async () => {
			await trackFbServerEvent({
				eventName: "CompleteRegistration",
				email: "test@example.com",
			});

			expect(mockSetEventName).toHaveBeenCalledWith("CompleteRegistration");
		});

		it("should set event time as Unix timestamp", async () => {
			const beforeTime = Math.floor(Date.now() / 1000);

			await trackFbServerEvent({
				eventName: "CompleteRegistration",
				email: "test@example.com",
			});

			const afterTime = Math.floor(Date.now() / 1000);

			expect(mockSetEventTime).toHaveBeenCalled();
			const calledTime = mockSetEventTime.mock.calls[0][0];
			expect(calledTime).toBeGreaterThanOrEqual(beforeTime);
			expect(calledTime).toBeLessThanOrEqual(afterTime);
		});

		it("should set action source to website", async () => {
			await trackFbServerEvent({
				eventName: "CompleteRegistration",
				email: "test@example.com",
			});

			expect(mockSetActionSource).toHaveBeenCalledWith("website");
		});

		it("should set event source URL when provided", async () => {
			await trackFbServerEvent({
				eventName: "CompleteRegistration",
				email: "test@example.com",
				eventSourceUrl: "https://knowledgegap.guide",
			});

			expect(mockSetEventSourceUrl).toHaveBeenCalledWith(
				"https://knowledgegap.guide",
			);
		});

		it("should not set event source URL when not provided", async () => {
			await trackFbServerEvent({
				eventName: "CompleteRegistration",
				email: "test@example.com",
			});

			expect(mockSetEventSourceUrl).not.toHaveBeenCalled();
		});
	});

	describe("user data", () => {
		beforeEach(() => {
			process.env.NODE_ENV = "production";
			process.env.FB_CONVERSIONS_ACCESS_TOKEN = "test-token";
		});

		it("should set email when provided", async () => {
			await trackFbServerEvent({
				eventName: "CompleteRegistration",
				email: "test@example.com",
			});

			expect(mockSetEmail).toHaveBeenCalledWith("test@example.com");
		});

		it("should not set email when not provided", async () => {
			await trackFbServerEvent({
				eventName: "CompleteRegistration",
			});

			expect(mockSetEmail).not.toHaveBeenCalled();
		});
	});

	describe("event execution", () => {
		beforeEach(() => {
			process.env.NODE_ENV = "production";
			process.env.FB_CONVERSIONS_ACCESS_TOKEN = "test-token";
		});

		it("should execute the event request", async () => {
			await trackFbServerEvent({
				eventName: "CompleteRegistration",
				email: "test@example.com",
			});

			expect(mockExecute).toHaveBeenCalledOnce();
		});

		it("should set events array with the server event", async () => {
			await trackFbServerEvent({
				eventName: "CompleteRegistration",
				email: "test@example.com",
			});

			expect(mockSetEvents).toHaveBeenCalled();
			const eventsArray = mockSetEvents.mock.calls[0][0];
			expect(Array.isArray(eventsArray)).toBe(true);
			expect(eventsArray).toHaveLength(1);
		});
	});

	describe("error handling", () => {
		beforeEach(() => {
			process.env.NODE_ENV = "production";
			process.env.FB_CONVERSIONS_ACCESS_TOKEN = "test-token";
		});

		it("should handle execution errors gracefully", async () => {
			const error = new Error("API Error");
			mockExecute.mockRejectedValueOnce(error);

			await expect(
				trackFbServerEvent({
					eventName: "CompleteRegistration",
					email: "test@example.com",
				}),
			).resolves.toBeUndefined();

			expect(notifyBugsnag).toHaveBeenCalledWith(
				"Failed to send Facebook server event:",
				expect.objectContaining({
					message: "API Error",
				}),
			);
		});

		it("should not throw errors when tracking fails", async () => {
			mockExecute.mockRejectedValueOnce(new Error("Network error"));

			const consoleErrorSpy = vi
				.spyOn(console, "error")
				.mockImplementation(() => {});

			await expect(
				trackFbServerEvent({
					eventName: "CompleteRegistration",
					email: "test@example.com",
				}),
			).resolves.toBeUndefined();

			consoleErrorSpy.mockRestore();
		});
	});

	describe("different event types", () => {
		beforeEach(() => {
			process.env.NODE_ENV = "production";
			process.env.FB_CONVERSIONS_ACCESS_TOKEN = "test-token";
		});

		it("should handle CompleteRegistration event", async () => {
			await trackFbServerEvent({
				eventName: "CompleteRegistration",
				email: "test@example.com",
			});

			expect(mockSetEventName).toHaveBeenCalledWith("CompleteRegistration");
		});

		it("should handle Purchase event", async () => {
			await trackFbServerEvent({
				eventName: "Purchase",
				email: "test@example.com",
			});

			expect(mockSetEventName).toHaveBeenCalledWith("Purchase");
		});

		it("should handle custom event names", async () => {
			await trackFbServerEvent({
				eventName: "CustomEvent",
				email: "test@example.com",
			});

			expect(mockSetEventName).toHaveBeenCalledWith("CustomEvent");
		});
	});
});
