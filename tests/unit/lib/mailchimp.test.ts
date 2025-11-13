import crypto from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Mock utilities
vi.mock("../../../postgres/utils", () => ({
	log: vi.fn(),
	logError: vi.fn(),
	notifyBugsnag: vi.fn(),
	mailchimpLog: vi.fn(),
}));

vi.mock("@mailchimp/mailchimp_marketing", () => ({
	default: {
		setConfig: vi.fn(),
		lists: {
			setListMember: vi.fn(),
			updateListMemberTags: vi.fn(),
		},
	},
}));

// Mock Bun for MD5 hashing
vi.stubGlobal("Bun", {
	CryptoHasher: class {
		algo: string;
		data = "";

		constructor(algo: string) {
			this.algo = algo;
		}

		update(data: string) {
			this.data = data;
			return this;
		}

		digest(encoding: string) {
			if (this.algo === "md5" && encoding === "hex") {
				return crypto.createHash("md5").update(this.data).digest("hex");
			}
			throw new Error(`Unsupported hash algorithm: ${this.algo}`);
		}
	},
} as any);

import mailchimp from "@mailchimp/mailchimp_marketing";
import { log, notifyBugsnag } from "../../../postgres/utils";
import { subscribeToMailchimp } from "../../../src/lib/mailchimp";

describe("Mailchimp Integration", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		process.env.MAILCHIMP_API_KEY = "test_api_key";
		process.env.MAILCHIMP_AUDIENCE_ID = "test_audience_id";
		process.env.MAILCHIMP_SERVER_PREFIX = "us1";
		process.env.NODE_ENV = "production";
	});

	describe("subscribeToMailchimp", () => {
		it("should skip subscription in non-production environment", async () => {
			process.env.NODE_ENV = "development";

			await subscribeToMailchimp({
				email: "test@example.com",
				name: "Test User",
			});

			expect(log).toHaveBeenCalledWith(
				expect.stringContaining("Skipping Mailchimp sync"),
			);
			expect(mailchimp.lists.setListMember).not.toHaveBeenCalled();
		});

		it("should skip subscription in test environment", async () => {
			process.env.NODE_ENV = "test";

			await subscribeToMailchimp({
				email: "test@example.com",
				name: "Test User",
			});

			expect(log).toHaveBeenCalledWith(
				expect.stringContaining("Skipping Mailchimp sync"),
			);
			expect(mailchimp.lists.setListMember).not.toHaveBeenCalled();
		});

		it("should subscribe user with full name in production", async () => {
			process.env.NODE_ENV = "production";
			vi.mocked(mailchimp.lists.setListMember).mockResolvedValue({} as any);
			vi.mocked(mailchimp.lists.updateListMemberTags).mockResolvedValue(
				{} as any,
			);

			await subscribeToMailchimp({
				email: "john.doe@example.com",
				name: "John Doe",
			});

			expect(vi.mocked(mailchimp.lists.setListMember)).toHaveBeenCalledWith(
				"test_audience_id",
				expect.any(String), // hashed email
				expect.objectContaining({
					email_address: "john.doe@example.com",
					status: "subscribed",
					status_if_new: "subscribed",
					merge_fields: {
						FNAME: "John",
						LNAME: "Doe",
					},
				}),
			);
		});

		it("should subscribe user with single name", async () => {
			process.env.NODE_ENV = "production";
			vi.mocked(mailchimp.lists.setListMember).mockResolvedValue({} as any);
			vi.mocked(mailchimp.lists.updateListMemberTags).mockResolvedValue(
				{} as any,
			);

			await subscribeToMailchimp({
				email: "jane@example.com",
				name: "Jane",
			});

			expect(vi.mocked(mailchimp.lists.setListMember)).toHaveBeenCalledWith(
				"test_audience_id",
				expect.any(String),
				expect.objectContaining({
					merge_fields: {
						FNAME: "Jane",
						LNAME: "",
					},
				}),
			);
		});

		it("should subscribe user with multiple parts in last name", async () => {
			process.env.NODE_ENV = "production";
			vi.mocked(mailchimp.lists.setListMember).mockResolvedValue({} as any);
			vi.mocked(mailchimp.lists.updateListMemberTags).mockResolvedValue(
				{} as any,
			);

			await subscribeToMailchimp({
				email: "maria@example.com",
				name: "Maria Guadalupe Garcia Lopez",
			});

			expect(vi.mocked(mailchimp.lists.setListMember)).toHaveBeenCalledWith(
				"test_audience_id",
				expect.any(String),
				expect.objectContaining({
					merge_fields: {
						FNAME: "Maria",
						LNAME: "Guadalupe Garcia Lopez",
					},
				}),
			);
		});

		it("should subscribe user without name", async () => {
			process.env.NODE_ENV = "production";
			vi.mocked(mailchimp.lists.setListMember).mockResolvedValue({} as any);
			vi.mocked(mailchimp.lists.updateListMemberTags).mockResolvedValue(
				{} as any,
			);

			await subscribeToMailchimp({
				email: "noname@example.com",
			});

			expect(vi.mocked(mailchimp.lists.setListMember)).toHaveBeenCalledWith(
				"test_audience_id",
				expect.any(String),
				expect.objectContaining({
					email_address: "noname@example.com",
					merge_fields: {
						FNAME: "",
						LNAME: "",
					},
				}),
			);
		});

		it("should subscribe user with null name", async () => {
			process.env.NODE_ENV = "production";
			vi.mocked(mailchimp.lists.setListMember).mockResolvedValue({} as any);
			vi.mocked(mailchimp.lists.updateListMemberTags).mockResolvedValue(
				{} as any,
			);

			await subscribeToMailchimp({
				email: "nullname@example.com",
				name: null,
			});

			expect(vi.mocked(mailchimp.lists.setListMember)).toHaveBeenCalledWith(
				"test_audience_id",
				expect.any(String),
				expect.objectContaining({
					merge_fields: {
						FNAME: "",
						LNAME: "",
					},
				}),
			);
		});

		it("should add tags when provided", async () => {
			process.env.NODE_ENV = "production";
			vi.mocked(mailchimp.lists.setListMember).mockResolvedValue({} as any);
			vi.mocked(mailchimp.lists.updateListMemberTags).mockResolvedValue(
				{} as any,
			);

			await subscribeToMailchimp({
				email: "tagged@example.com",
				name: "Tagged User",
				tags: ["Knowledge Gap Guide", "Premium"],
			});

			expect(
				vi.mocked(mailchimp.lists.updateListMemberTags),
			).toHaveBeenCalledWith("test_audience_id", expect.any(String), {
				tags: [
					{ name: "Knowledge Gap Guide", status: "active" },
					{ name: "Premium", status: "active" },
				],
			});
		});

		it("should not add tags when none provided", async () => {
			process.env.NODE_ENV = "production";
			vi.mocked(mailchimp.lists.setListMember).mockResolvedValue({} as any);
			vi.mocked(mailchimp.lists.updateListMemberTags).mockResolvedValue(
				{} as any,
			);

			await subscribeToMailchimp({
				email: "notagged@example.com",
				name: "No Tags User",
			});

			expect(
				vi.mocked(mailchimp.lists.updateListMemberTags),
			).toHaveBeenCalledWith("test_audience_id", expect.any(String), {
				tags: [],
			});
		});

		it("should lowercase email before hashing", async () => {
			process.env.NODE_ENV = "production";
			vi.mocked(mailchimp.lists.setListMember).mockResolvedValue({} as any);
			vi.mocked(mailchimp.lists.updateListMemberTags).mockResolvedValue(
				{} as any,
			);

			await subscribeToMailchimp({
				email: "MixedCase@Example.COM",
				name: "Test",
			});

			expect(vi.mocked(mailchimp.lists.setListMember)).toHaveBeenCalledWith(
				"test_audience_id",
				expect.any(String),
				expect.objectContaining({
					email_address: "mixedcase@example.com",
				}),
			);
		});

		it("should log success message", async () => {
			process.env.NODE_ENV = "production";
			vi.mocked(mailchimp.lists.setListMember).mockResolvedValue({} as any);
			vi.mocked(mailchimp.lists.updateListMemberTags).mockResolvedValue(
				{} as any,
			);

			await subscribeToMailchimp({
				email: "success@example.com",
				name: "Success User",
			});

			expect(log).toHaveBeenCalledWith(
				expect.stringContaining("Successfully subscribed success@example.com"),
			);
		});

		it("should handle missing MAILCHIMP_AUDIENCE_ID", async () => {
			process.env.NODE_ENV = "production";
			delete process.env.MAILCHIMP_AUDIENCE_ID;

			await subscribeToMailchimp({
				email: "noaudience@example.com",
				name: "Test",
			});

			expect(notifyBugsnag).toHaveBeenCalledWith(
				"Error subscribing user to Mailchimp",
				expect.any(Error),
			);
			expect(vi.mocked(mailchimp.lists.setListMember)).not.toHaveBeenCalled();
		});

		it("should handle Mailchimp API errors without throwing", async () => {
			process.env.NODE_ENV = "production";
			const apiError = new Error("Mailchimp API error");
			vi.mocked(mailchimp.lists.setListMember).mockRejectedValue(apiError);

			await subscribeToMailchimp({
				email: "error@example.com",
				name: "Error User",
			});

			expect(notifyBugsnag).toHaveBeenCalledWith(
				"Error subscribing user to Mailchimp",
				apiError,
			);
		});

		it("should continue even if tag addition fails", async () => {
			process.env.NODE_ENV = "production";
			vi.mocked(mailchimp.lists.setListMember).mockResolvedValue({} as any);
			const tagError = new Error("Tag addition failed");
			vi.mocked(mailchimp.lists.updateListMemberTags).mockRejectedValue(
				tagError,
			);

			await subscribeToMailchimp({
				email: "tagerror@example.com",
				name: "Tag Error User",
				tags: ["Failed Tag"],
			});

			expect(vi.mocked(mailchimp.lists.setListMember)).toHaveBeenCalled();
			expect(notifyBugsnag).toHaveBeenCalledWith(
				expect.stringContaining("Error adding tags to Mailchimp subscriber"),
				tagError,
			);
		});
	});

	describe("email hashing", () => {
		it("should produce consistent hash for same email", async () => {
			process.env.NODE_ENV = "production";
			vi.mocked(mailchimp.lists.setListMember).mockResolvedValue({} as any);
			vi.mocked(mailchimp.lists.updateListMemberTags).mockResolvedValue(
				{} as any,
			);

			const email = "consistent@example.com";

			await subscribeToMailchimp({ email, name: "First Call" });
			const firstHash = vi.mocked(mailchimp.lists.setListMember).mock
				.calls[0][1];

			vi.clearAllMocks();
			vi.mocked(mailchimp.lists.setListMember).mockResolvedValue({} as any);
			vi.mocked(mailchimp.lists.updateListMemberTags).mockResolvedValue(
				{} as any,
			);

			await subscribeToMailchimp({ email, name: "Second Call" });
			const secondHash = vi.mocked(mailchimp.lists.setListMember).mock
				.calls[0][1];

			expect(firstHash).toBe(secondHash);
		});

		it("should produce different hashes for different emails", async () => {
			process.env.NODE_ENV = "production";
			vi.mocked(mailchimp.lists.setListMember).mockResolvedValue({} as any);
			vi.mocked(mailchimp.lists.updateListMemberTags).mockResolvedValue(
				{} as any,
			);

			await subscribeToMailchimp({ email: "first@example.com", name: "First" });
			const firstHash = vi.mocked(mailchimp.lists.setListMember).mock
				.calls[0][1];

			vi.clearAllMocks();
			vi.mocked(mailchimp.lists.setListMember).mockResolvedValue({} as any);
			vi.mocked(mailchimp.lists.updateListMemberTags).mockResolvedValue(
				{} as any,
			);

			await subscribeToMailchimp({
				email: "second@example.com",
				name: "Second",
			});
			const secondHash = vi.mocked(mailchimp.lists.setListMember).mock
				.calls[0][1];

			expect(firstHash).not.toBe(secondHash);
		});

		it("should produce same hash regardless of email case", async () => {
			process.env.NODE_ENV = "production";
			vi.mocked(mailchimp.lists.setListMember).mockResolvedValue({} as any);
			vi.mocked(mailchimp.lists.updateListMemberTags).mockResolvedValue(
				{} as any,
			);

			await subscribeToMailchimp({
				email: "CaseSensitive@Example.COM",
				name: "Case Test",
			});
			const uppercaseHash = vi.mocked(mailchimp.lists.setListMember).mock
				.calls[0][1];

			vi.clearAllMocks();
			vi.mocked(mailchimp.lists.setListMember).mockResolvedValue({} as any);
			vi.mocked(mailchimp.lists.updateListMemberTags).mockResolvedValue(
				{} as any,
			);

			await subscribeToMailchimp({
				email: "casesensitive@example.com",
				name: "Case Test",
			});
			const lowercaseHash = vi.mocked(mailchimp.lists.setListMember).mock
				.calls[0][1];

			expect(uppercaseHash).toBe(lowercaseHash);
		});
	});
});
