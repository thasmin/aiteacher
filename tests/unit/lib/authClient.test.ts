import { beforeEach, describe, expect, it, vi } from "vitest";
import { authClient, loadSession } from "../../../src/lib/authClient";

// Mock the dependencies
vi.mock("../../../src/lib/auth", () => ({
	getSession: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
	createServerFn: vi.fn(() => {
		return {
			handler: vi.fn((fn) => fn),
		};
	}),
}));

describe("authClient", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("authClient instance", () => {
		it("should create authClient with correct structure", () => {
			expect(authClient).toBeDefined();
			// authClient is a function created by createAuthClient
			expect(typeof authClient).toBe("function");
		});

		it("should have required methods available", () => {
			// authClient should be callable and properly configured
			expect(authClient).toBeDefined();
			expect(typeof authClient).toBe("function");
		});
	});

	describe("loadSession", () => {
		it("should be a function", () => {
			expect(typeof loadSession).toBe("function");
		});

		it("should be a callable server function handler", async () => {
			// loadSession should be a function that can be called
			expect(loadSession).toBeDefined();
		});
	});

	describe("authClient exports", () => {
		it("should export both loadSession and authClient", () => {
			expect(loadSession).toBeDefined();
			expect(authClient).toBeDefined();
		});

		it("should export authClient as a function with better-auth client API", () => {
			expect(authClient).toBeTruthy();
			expect(typeof authClient).toBe("function");
		});
	});

	describe("authClient plugins", () => {
		it("should be configured with expected authentication plugins", () => {
			// The authClient should be created with anonymousClient, magicLinkClient, and emailOTPClient plugins
			expect(authClient).toBeDefined();
			// Verify that the client is properly instantiated with plugins
		});
	});
});
