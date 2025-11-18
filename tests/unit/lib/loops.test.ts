import { beforeEach, describe, expect, it, vi } from "vitest";

// Mock utilities
vi.mock("../../../postgres/utils", () => ({
	log: vi.fn(),
	logError: vi.fn(),
	notifyBugsnag: vi.fn(),
	mailchimpLog: vi.fn(),
}));

// Mock Loops client
const mockFindContact = vi.fn();
const mockCreateContact = vi.fn();
const mockUpdateContact = vi.fn();
const mockSendEvent = vi.fn();

vi.mock("loops", () => ({
	LoopsClient: vi.fn(function (this: any) {
		this.findContact = mockFindContact;
		this.createContact = mockCreateContact;
		this.updateContact = mockUpdateContact;
		this.sendEvent = mockSendEvent;
	}),
}));

import { log, notifyBugsnag } from "../../../postgres/utils";
import { subscribeToLoops } from "../../../src/lib/loops";

describe("Loops Integration", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		process.env.LOOPS_API_KEY = "test_loops_api_key";
		process.env.NODE_ENV = "production";
	});

	describe("subscribeToLoops", () => {
		it("should skip subscription in non-production environment", async () => {
			process.env.NODE_ENV = "development";

			await subscribeToLoops({
				email: "test@example.com",
				name: "Test User",
			});

			expect(log).toHaveBeenCalledWith(
				expect.stringContaining("Skipping Loops sync"),
			);
			expect(mockFindContact).not.toHaveBeenCalled();
			expect(mockCreateContact).not.toHaveBeenCalled();
			expect(mockUpdateContact).not.toHaveBeenCalled();
			expect(mockSendEvent).not.toHaveBeenCalled();
		});

		it("should skip subscription in test environment", async () => {
			process.env.NODE_ENV = "test";

			await subscribeToLoops({
				email: "test@example.com",
				name: "Test User",
			});

			expect(log).toHaveBeenCalledWith(
				expect.stringContaining("Skipping Loops sync"),
			);
			expect(mockFindContact).not.toHaveBeenCalled();
			expect(mockCreateContact).not.toHaveBeenCalled();
			expect(mockUpdateContact).not.toHaveBeenCalled();
			expect(mockSendEvent).not.toHaveBeenCalled();
		});

		describe("new contact creation", () => {
			beforeEach(() => {
				// Contact doesn't exist
				mockFindContact.mockResolvedValue(null);
				mockCreateContact.mockResolvedValue({ success: true, id: "new_id" });
				mockSendEvent.mockResolvedValue({ success: true });
			});

			it("should create new contact with full name", async () => {
				await subscribeToLoops({
					email: "john.doe@example.com",
					name: "John Doe",
				});

				expect(mockFindContact).toHaveBeenCalledWith({
					email: "john.doe@example.com",
				});

				expect(mockCreateContact).toHaveBeenCalledWith({
					email: "john.doe@example.com",
					properties: {
						firstName: "John",
						lastName: "Doe",
					},
				});

				expect(mockSendEvent).toHaveBeenCalledWith({
					email: "john.doe@example.com",
					eventName: "trigger-welcome-loop",
				});

				expect(mockUpdateContact).not.toHaveBeenCalled();
			});

			it("should create new contact with single name", async () => {
				await subscribeToLoops({
					email: "jane@example.com",
					name: "Jane",
				});

				expect(mockCreateContact).toHaveBeenCalledWith({
					email: "jane@example.com",
					properties: {
						firstName: "Jane",
					},
				});

				expect(mockSendEvent).toHaveBeenCalledWith({
					email: "jane@example.com",
					eventName: "trigger-welcome-loop",
				});
			});

			it("should create new contact with multiple parts in last name", async () => {
				await subscribeToLoops({
					email: "maria@example.com",
					name: "Maria Guadalupe Garcia Lopez",
				});

				expect(mockCreateContact).toHaveBeenCalledWith({
					email: "maria@example.com",
					properties: {
						firstName: "Maria",
						lastName: "Guadalupe Garcia Lopez",
					},
				});

				expect(mockSendEvent).toHaveBeenCalledWith({
					email: "maria@example.com",
					eventName: "trigger-welcome-loop",
				});
			});

			it("should create new contact without name", async () => {
				await subscribeToLoops({
					email: "noname@example.com",
				});

				expect(mockCreateContact).toHaveBeenCalledWith({
					email: "noname@example.com",
					properties: {},
				});

				expect(mockSendEvent).toHaveBeenCalledWith({
					email: "noname@example.com",
					eventName: "trigger-welcome-loop",
				});
			});

			it("should lowercase email when creating contact", async () => {
				await subscribeToLoops({
					email: "MixedCase@Example.COM",
					name: "Test",
				});

				expect(mockFindContact).toHaveBeenCalledWith({
					email: "mixedcase@example.com",
				});

				expect(mockCreateContact).toHaveBeenCalledWith({
					email: "mixedcase@example.com",
					properties: {
						firstName: "Test",
					},
				});

				expect(mockSendEvent).toHaveBeenCalledWith({
					email: "mixedcase@example.com",
					eventName: "trigger-welcome-loop",
				});
			});
		});

		describe("existing contact update", () => {
			beforeEach(() => {
				// Contact exists
				mockFindContact.mockResolvedValue({ id: "existing_id", email: "test@example.com" });
				mockUpdateContact.mockResolvedValue({ success: true });
			});

			it("should update existing contact with full name", async () => {
				await subscribeToLoops({
					email: "john.doe@example.com",
					name: "John Doe",
				});

				expect(mockFindContact).toHaveBeenCalledWith({
					email: "john.doe@example.com",
				});

				expect(mockUpdateContact).toHaveBeenCalledWith({
					email: "john.doe@example.com",
					properties: {
						firstName: "John",
						lastName: "Doe",
					},
				});

				expect(mockCreateContact).not.toHaveBeenCalled();
				expect(mockSendEvent).not.toHaveBeenCalled();
			});

			it("should update existing contact with single name", async () => {
				await subscribeToLoops({
					email: "jane@example.com",
					name: "Jane",
				});

				expect(mockUpdateContact).toHaveBeenCalledWith({
					email: "jane@example.com",
					properties: {
						firstName: "Jane",
					},
				});

				expect(mockSendEvent).not.toHaveBeenCalled();
			});

			it("should not send welcome event for existing contacts", async () => {
				await subscribeToLoops({
					email: "existing@example.com",
					name: "Existing User",
				});

				expect(mockUpdateContact).toHaveBeenCalled();
				expect(mockSendEvent).not.toHaveBeenCalled();
			});
		});

		describe("error handling", () => {
			it("should handle missing LOOPS_API_KEY", async () => {
				delete process.env.LOOPS_API_KEY;

				await subscribeToLoops({
					email: "nokey@example.com",
					name: "Test",
				});

				expect(notifyBugsnag).toHaveBeenCalledWith(
					"Error subscribing user to Loops",
					expect.any(Error),
				);
				expect(mockFindContact).not.toHaveBeenCalled();
				expect(mockCreateContact).not.toHaveBeenCalled();
				expect(mockUpdateContact).not.toHaveBeenCalled();
			});

			it("should handle findContact API errors without throwing", async () => {
				const apiError = new Error("findContact API error");
				mockFindContact.mockRejectedValue(apiError);

				await subscribeToLoops({
					email: "error@example.com",
					name: "Error User",
				});

				expect(notifyBugsnag).toHaveBeenCalledWith(
					"Error subscribing user to Loops",
					apiError,
				);
			});

			it("should handle createContact API errors without throwing", async () => {
				mockFindContact.mockResolvedValue(null);
				const apiError = new Error("createContact API error");
				mockCreateContact.mockRejectedValue(apiError);

				await subscribeToLoops({
					email: "error@example.com",
					name: "Error User",
				});

				expect(notifyBugsnag).toHaveBeenCalledWith(
					"Error subscribing user to Loops",
					apiError,
				);
			});

			it("should handle updateContact API errors without throwing", async () => {
				mockFindContact.mockResolvedValue({ id: "existing_id", email: "test@example.com" });
				const apiError = new Error("updateContact API error");
				mockUpdateContact.mockRejectedValue(apiError);

				await subscribeToLoops({
					email: "error@example.com",
					name: "Error User",
				});

				expect(notifyBugsnag).toHaveBeenCalledWith(
					"Error subscribing user to Loops",
					apiError,
				);
			});

			it("should not throw errors even when API fails", async () => {
				mockFindContact.mockRejectedValue(new Error("API failure"));

				await expect(
					subscribeToLoops({
						email: "nothrow@example.com",
						name: "No Throw User",
					}),
				).resolves.not.toThrow();
			});
		});

		describe("logging", () => {
			it("should log success message for new contacts", async () => {
				mockFindContact.mockResolvedValue(null);
				mockCreateContact.mockResolvedValue({ success: true, id: "new_id" });
				mockSendEvent.mockResolvedValue({ success: true });

				await subscribeToLoops({
					email: "success@example.com",
					name: "Success User",
				});

				expect(log).toHaveBeenCalledWith(
					expect.stringContaining("Successfully subscribed success@example.com"),
				);
			});

			it("should log success message for existing contacts", async () => {
				mockFindContact.mockResolvedValue({ id: "existing_id", email: "test@example.com" });
				mockUpdateContact.mockResolvedValue({ success: true });

				await subscribeToLoops({
					email: "existing@example.com",
					name: "Existing User",
				});

				expect(log).toHaveBeenCalledWith(
					expect.stringContaining("Successfully subscribed existing@example.com"),
				);
			});
		});
	});
});
