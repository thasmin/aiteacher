import { beforeEach, describe, expect, it, vi } from "vitest";

// Mock utilities
vi.mock("../../../postgres/utils", () => ({
	log: vi.fn(),
	logError: vi.fn(),
	notifyBugsnag: vi.fn(),
}));

// Mock database
const mockDbSelect = vi.fn();
const mockDbWhere = vi.fn();
const mockDbExecuteTakeFirst = vi.fn();

vi.mock("../../../src/lib/db/db", () => ({
	default: {
		selectFrom: vi.fn(() => ({
			select: mockDbSelect,
		})),
	},
}));

// Mock Loops client
const mockFindContact = vi.fn();
const mockCreateContact = vi.fn();
const mockUpdateContact = vi.fn();
const mockSendEvent = vi.fn();
const mockSendTransactionalEmail = vi.fn();

vi.mock("loops", () => ({
	LoopsClient: vi.fn(function (this: any) {
		this.findContact = mockFindContact;
		this.createContact = mockCreateContact;
		this.updateContact = mockUpdateContact;
		this.sendEvent = mockSendEvent;
		this.sendTransactionalEmail = mockSendTransactionalEmail;
	}),
}));

import { log, notifyBugsnag } from "../../../postgres/utils";
import {
	sendLoopsTransactionalEmail,
	subscribeToLoops,
} from "../../../src/lib/loops";

describe("Loops Integration", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		// Reset database mocks to return no subscription/purchase by default
		mockDbExecuteTakeFirst.mockResolvedValue(undefined);
		// Chain the mock: select().where().where().executeTakeFirst()
		const whereChain = {
			where: mockDbWhere,
			executeTakeFirst: mockDbExecuteTakeFirst,
		};
		mockDbWhere.mockReturnValue(whereChain);
		mockDbSelect.mockReturnValue(whereChain);
		process.env.LOOPS_API_KEY = "test_loops_api_key";
		process.env.LOOPS_MAGIC_LINK_TEMPLATE_ID = "test_magic_link_template";
		process.env.LOOPS_OTP_TEMPLATE_ID = "test_otp_template";
		process.env.LOOPS_FEEDBACK_TEMPLATE_ID = "test_feedback_template";
		process.env.NODE_ENV = "production";
	});

	describe("subscribeToLoops", () => {
		it("should skip subscription in non-production environment", async () => {
			process.env.NODE_ENV = "development";

			await subscribeToLoops({
				email: "test@example.com",
				name: "Test User",
				userId: "test-user-id",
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
				userId: "test-user-id",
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
				mockFindContact.mockResolvedValue([]);
				mockCreateContact.mockResolvedValue({ success: true, id: "new_id" });
				mockSendEvent.mockResolvedValue({ success: true });
			});

			it("should create new contact with full name", async () => {
				await subscribeToLoops({
					email: "john.doe@example.com",
					name: "John Doe",
					userId: "test-user-id",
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

				expect(mockSendEvent).toHaveBeenCalledTimes(1);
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
					userId: "test-user-id",
				});

				expect(mockCreateContact).toHaveBeenCalledWith({
					email: "jane@example.com",
					properties: {
						firstName: "Jane",
					},
				});

				expect(mockSendEvent).toHaveBeenCalledTimes(1);
				expect(mockSendEvent).toHaveBeenCalledWith({
					email: "jane@example.com",
					eventName: "trigger-welcome-loop",
				});
			});

			it("should create new contact with multiple parts in last name", async () => {
				await subscribeToLoops({
					email: "maria@example.com",
					name: "Maria Guadalupe Garcia Lopez",
					userId: "test-user-id",
				});

				expect(mockCreateContact).toHaveBeenCalledWith({
					email: "maria@example.com",
					properties: {
						firstName: "Maria",
						lastName: "Guadalupe Garcia Lopez",
					},
				});

				expect(mockSendEvent).toHaveBeenCalledTimes(1);
				expect(mockSendEvent).toHaveBeenCalledWith({
					email: "maria@example.com",
					eventName: "trigger-welcome-loop",
				});
			});

			it("should create new contact without name", async () => {
				await subscribeToLoops({
					email: "noname@example.com",
					userId: "test-user-id",
				});

				expect(mockCreateContact).toHaveBeenCalledWith({
					email: "noname@example.com",
					properties: {},
				});

				expect(mockSendEvent).toHaveBeenCalledTimes(1);
				expect(mockSendEvent).toHaveBeenCalledWith({
					email: "noname@example.com",
					eventName: "trigger-welcome-loop",
				});
			});

			it("should lowercase email when creating contact", async () => {
				await subscribeToLoops({
					email: "MixedCase@Example.COM",
					name: "Test",
					userId: "test-user-id",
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

				expect(mockSendEvent).toHaveBeenCalledTimes(1);
				expect(mockSendEvent).toHaveBeenCalledWith({
					email: "mixedcase@example.com",
					eventName: "trigger-welcome-loop",
				});
			});
		});

		describe("existing contact update", () => {
			beforeEach(() => {
				// Contact exists
				mockFindContact.mockResolvedValue([
					{
						id: "existing_id",
						email: "test@example.com",
					},
				]);
				mockUpdateContact.mockResolvedValue({ success: true });
			});

			it("should update existing contact with full name", async () => {
				await subscribeToLoops({
					email: "john.doe@example.com",
					name: "John Doe",
					userId: "test-user-id",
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
					userId: "test-user-id",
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
					userId: "test-user-id",
				});

				expect(mockUpdateContact).toHaveBeenCalled();
				expect(mockSendEvent).not.toHaveBeenCalled();
			});
		});

		describe("paid customer subscription", () => {
			beforeEach(() => {
				// Contact doesn't exist
				mockFindContact.mockResolvedValue([]);
				mockCreateContact.mockResolvedValue({ success: true, id: "new_id" });
				mockSendEvent.mockResolvedValue({ success: true });
				// Mock database to return a purchase/subscription
				mockDbExecuteTakeFirst.mockResolvedValue({ id: "test-id" });
			});

			it("should set hasSubscribed property when user has a purchase", async () => {
				await subscribeToLoops({
					email: "customer@example.com",
					name: "Paying Customer",
					userId: "paying-user-id",
				});

				expect(mockCreateContact).toHaveBeenCalledWith({
					email: "customer@example.com",
					properties: {
						firstName: "Paying",
						lastName: "Customer",
						hasSubscribed: "true",
					},
				});
			});

			it("should send subscribed event when user has a purchase", async () => {
				await subscribeToLoops({
					email: "customer@example.com",
					name: "Paying Customer",
					userId: "paying-user-id",
				});

				expect(mockSendEvent).toHaveBeenCalledWith({
					email: "customer@example.com",
					eventName: "subscribed",
				});
			});

			it("should send both subscribed and trigger-welcome-loop events for new paid customers", async () => {
				await subscribeToLoops({
					email: "newcustomer@example.com",
					name: "New Customer",
					userId: "paying-user-id",
				});

				expect(mockSendEvent).toHaveBeenCalledTimes(2);
				expect(mockSendEvent).toHaveBeenCalledWith({
					email: "newcustomer@example.com",
					eventName: "subscribed",
				});
				expect(mockSendEvent).toHaveBeenCalledWith({
					email: "newcustomer@example.com",
					eventName: "trigger-welcome-loop",
				});
			});

			it("should update existing customer with hasSubscribed when user has a purchase", async () => {
				mockFindContact.mockResolvedValue([
					{
						id: "existing_id",
						email: "existing@example.com",
					},
				]);
				mockUpdateContact.mockResolvedValue({ success: true });

				await subscribeToLoops({
					email: "existing@example.com",
					name: "Existing Customer",
					userId: "paying-user-id",
				});

				expect(mockUpdateContact).toHaveBeenCalledWith({
					email: "existing@example.com",
					properties: {
						firstName: "Existing",
						lastName: "Customer",
						hasSubscribed: "true",
					},
				});

				expect(mockSendEvent).not.toHaveBeenCalled();
			});

			it("should handle paid customer without name", async () => {
				await subscribeToLoops({
					email: "noname@example.com",
					userId: "paying-user-id",
				});

				expect(mockCreateContact).toHaveBeenCalledWith({
					email: "noname@example.com",
					properties: {
						hasSubscribed: "true",
					},
				});

				expect(mockSendEvent).toHaveBeenCalledTimes(2);
			});
		});

		describe("error handling", () => {
			it("should handle missing LOOPS_API_KEY", async () => {
				delete process.env.LOOPS_API_KEY;

				await subscribeToLoops({
					email: "nokey@example.com",
					name: "Test",
					userId: "test-user-id",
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
					userId: "test-user-id",
				});

				expect(notifyBugsnag).toHaveBeenCalledWith(
					"Error subscribing user to Loops",
					apiError,
				);
			});

			it("should handle createContact API errors without throwing", async () => {
				mockFindContact.mockResolvedValue([]);
				const apiError = new Error("createContact API error");
				mockCreateContact.mockRejectedValue(apiError);

				await subscribeToLoops({
					email: "error@example.com",
					name: "Error User",
					userId: "test-user-id",
				});

				expect(notifyBugsnag).toHaveBeenCalledWith(
					"Error subscribing user to Loops",
					apiError,
				);
			});

			it("should handle updateContact API errors without throwing", async () => {
				mockFindContact.mockResolvedValue([
					{
						id: "existing_id",
						email: "test@example.com",
					},
				]);
				const apiError = new Error("updateContact API error");
				mockUpdateContact.mockRejectedValue(apiError);

				await subscribeToLoops({
					email: "error@example.com",
					name: "Error User",
					userId: "test-user-id",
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
						userId: "test-user-id",
					}),
				).resolves.not.toThrow();
			});
		});

		describe("logging", () => {
			it("should log success message for new contacts", async () => {
				mockFindContact.mockResolvedValue([]);
				mockCreateContact.mockResolvedValue({ success: true, id: "new_id" });
				mockSendEvent.mockResolvedValue({ success: true });

				await subscribeToLoops({
					email: "success@example.com",
					name: "Success User",
					userId: "test-user-id",
				});

				expect(log).toHaveBeenCalledWith(
					expect.stringContaining(
						"Successfully subscribed success@example.com",
					),
				);
			});

			it("should log success message for existing contacts", async () => {
				mockFindContact.mockResolvedValue([
					{
						id: "existing_id",
						email: "test@example.com",
					},
				]);
				mockUpdateContact.mockResolvedValue({ success: true });

				await subscribeToLoops({
					email: "existing@example.com",
					name: "Existing User",
					userId: "test-user-id",
				});

				expect(log).toHaveBeenCalledWith(
					expect.stringContaining(
						"Successfully subscribed existing@example.com",
					),
				);
			});
		});
	});

	describe("sendLoopsTransactionalEmail", () => {
		beforeEach(() => {
			mockSendTransactionalEmail.mockResolvedValue({ success: true });
		});

		describe("test environment", () => {
			it("should skip sending in test environment", async () => {
				process.env.NODE_ENV = "test";

				await sendLoopsTransactionalEmail({
					email: "test@example.com",
					transactionalId: "test_template",
					dataVariables: { name: "Test User" },
				});

				expect(log).toHaveBeenCalledWith(
					expect.stringContaining("Skipping transactional email"),
				);
				expect(mockSendTransactionalEmail).not.toHaveBeenCalled();
			});
		});

		describe("successful sending", () => {
			it("should send transactional email with basic data", async () => {
				await sendLoopsTransactionalEmail({
					email: "user@example.com",
					transactionalId: "test_template_123",
					dataVariables: {
						name: "John Doe",
						url: "https://example.com/verify",
					},
				});

				expect(mockSendTransactionalEmail).toHaveBeenCalledWith({
					email: "user@example.com",
					transactionalId: "test_template_123",
					dataVariables: {
						name: "John Doe",
						url: "https://example.com/verify",
					},
				});

				expect(log).toHaveBeenCalledWith(
					expect.stringContaining(
						"Successfully sent transactional email (test_template_123)",
					),
				);
			});

			it("should send transactional email without data variables", async () => {
				await sendLoopsTransactionalEmail({
					email: "simple@example.com",
					transactionalId: "simple_template",
				});

				expect(mockSendTransactionalEmail).toHaveBeenCalledWith({
					email: "simple@example.com",
					transactionalId: "simple_template",
					dataVariables: undefined,
				});
			});

			it("should lowercase email addresses", async () => {
				await sendLoopsTransactionalEmail({
					email: "MixedCase@Example.COM",
					transactionalId: "test_template",
				});

				expect(mockSendTransactionalEmail).toHaveBeenCalledWith({
					email: "mixedcase@example.com",
					transactionalId: "test_template",
					dataVariables: undefined,
				});
			});

			it("should handle numeric data variables", async () => {
				await sendLoopsTransactionalEmail({
					email: "numbers@example.com",
					transactionalId: "test_template",
					dataVariables: {
						count: 42,
						year: 2025,
						name: "Test",
					},
				});

				expect(mockSendTransactionalEmail).toHaveBeenCalledWith({
					email: "numbers@example.com",
					transactionalId: "test_template",
					dataVariables: {
						count: 42,
						year: 2025,
						name: "Test",
					},
				});
			});
		});

		describe("error handling", () => {
			it("should handle missing LOOPS_API_KEY", async () => {
				delete process.env.LOOPS_API_KEY;

				await expect(
					sendLoopsTransactionalEmail({
						email: "test@example.com",
						transactionalId: "test_template",
					}),
				).rejects.toThrow("LOOPS_API_KEY environment variable is not set");

				expect(notifyBugsnag).toHaveBeenCalledWith(
					"Error sending transactional email via Loops",
					expect.any(Error),
				);
			});

			it("should handle API errors and re-throw", async () => {
				const apiError = new Error("Loops API error");
				mockSendTransactionalEmail.mockRejectedValue(apiError);

				await expect(
					sendLoopsTransactionalEmail({
						email: "error@example.com",
						transactionalId: "test_template",
					}),
				).rejects.toThrow("Loops API error");

				expect(notifyBugsnag).toHaveBeenCalledWith(
					"Error sending transactional email via Loops",
					apiError,
				);
			});

			it("should log errors with email and template details", async () => {
				const consoleErrorSpy = vi.spyOn(console, "error");
				mockSendTransactionalEmail.mockRejectedValue(
					new Error("Network error"),
				);

				await expect(
					sendLoopsTransactionalEmail({
						email: "failing@example.com",
						transactionalId: "failing_template",
					}),
				).rejects.toThrow();

				expect(consoleErrorSpy).toHaveBeenCalledWith(
					expect.stringContaining("Error sending transactional email to"),
					expect.any(Error),
				);

				consoleErrorSpy.mockRestore();
			});
		});

		describe("environment handling", () => {
			it("should send emails in development environment", async () => {
				process.env.NODE_ENV = "development";

				await sendLoopsTransactionalEmail({
					email: "dev@example.com",
					transactionalId: "dev_template",
				});

				expect(mockSendTransactionalEmail).toHaveBeenCalled();
			});

			it("should send emails in production environment", async () => {
				process.env.NODE_ENV = "production";

				await sendLoopsTransactionalEmail({
					email: "prod@example.com",
					transactionalId: "prod_template",
				});

				expect(mockSendTransactionalEmail).toHaveBeenCalled();
			});
		});
	});
});
