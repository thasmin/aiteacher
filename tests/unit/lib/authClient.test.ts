import { beforeEach, describe, expect, it, vi } from "vitest";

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

// Mock better-auth client plugins to track which plugins are included
const mockAnonymousClient = vi.fn(() => ({ name: "anonymousClient" }));
const mockMagicLinkClient = vi.fn(() => ({ name: "magicLinkClient" }));
const mockEmailOTPClient = vi.fn(() => ({ name: "emailOTPClient" }));

vi.mock("better-auth/client/plugins", () => ({
	anonymousClient: mockAnonymousClient,
	magicLinkClient: mockMagicLinkClient,
	emailOTPClient: mockEmailOTPClient,
}));

vi.mock("better-auth/client", () => ({
	createAuthClient: vi.fn((config) => {
		const client = vi.fn();
		(client as any).config = config;
		return client;
	}),
}));

describe("authClient", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("anonymous login feature flag", () => {
		it("should exclude anonymousClient when VITE_ENABLE_ANONYMOUS_LOGIN is not set", async () => {
			// Clear module cache to re-import with new env
			vi.resetModules();

			// Don't set the env var (undefined by default)
			delete (import.meta.env as any).VITE_ENABLE_ANONYMOUS_LOGIN;

			const { authClient } = await import("../../../src/lib/authClient");

			expect(authClient).toBeDefined();
			expect(mockAnonymousClient).not.toHaveBeenCalled();
			expect(mockMagicLinkClient).toHaveBeenCalled();
			expect(mockEmailOTPClient).toHaveBeenCalled();
		});

		it('should exclude anonymousClient when VITE_ENABLE_ANONYMOUS_LOGIN is "false"', async () => {
			vi.resetModules();

			(import.meta.env as any).VITE_ENABLE_ANONYMOUS_LOGIN = "false";

			const { authClient } = await import("../../../src/lib/authClient");

			expect(authClient).toBeDefined();
			expect(mockAnonymousClient).not.toHaveBeenCalled();
			expect(mockMagicLinkClient).toHaveBeenCalled();
			expect(mockEmailOTPClient).toHaveBeenCalled();
		});

		it('should include anonymousClient when VITE_ENABLE_ANONYMOUS_LOGIN is "true"', async () => {
			vi.resetModules();

			(import.meta.env as any).VITE_ENABLE_ANONYMOUS_LOGIN = "true";

			const { authClient } = await import("../../../src/lib/authClient");

			expect(authClient).toBeDefined();
			expect(mockAnonymousClient).toHaveBeenCalled();
			expect(mockMagicLinkClient).toHaveBeenCalled();
			expect(mockEmailOTPClient).toHaveBeenCalled();
		});

		it('should exclude anonymousClient when VITE_ENABLE_ANONYMOUS_LOGIN is any value other than "true"', async () => {
			vi.resetModules();

			(import.meta.env as any).VITE_ENABLE_ANONYMOUS_LOGIN = "yes";

			const { authClient } = await import("../../../src/lib/authClient");

			expect(authClient).toBeDefined();
			expect(mockAnonymousClient).not.toHaveBeenCalled();
			expect(mockMagicLinkClient).toHaveBeenCalled();
			expect(mockEmailOTPClient).toHaveBeenCalled();
		});
	});

	describe("loadSession", () => {
		it("should be a function", async () => {
			vi.resetModules();
			const { loadSession } = await import("../../../src/lib/authClient");

			expect(typeof loadSession).toBe("function");
		});

		it("should be a callable server function handler", async () => {
			vi.resetModules();
			const { loadSession } = await import("../../../src/lib/authClient");

			expect(loadSession).toBeDefined();
		});
	});

	describe("authClient exports", () => {
		it("should export both loadSession and authClient", async () => {
			vi.resetModules();
			const module = await import("../../../src/lib/authClient");

			expect(module.loadSession).toBeDefined();
			expect(module.authClient).toBeDefined();
		});

		it("should always include magicLinkClient and emailOTPClient plugins", async () => {
			vi.resetModules();
			delete (import.meta.env as any).VITE_ENABLE_ANONYMOUS_LOGIN;

			await import("../../../src/lib/authClient");

			expect(mockMagicLinkClient).toHaveBeenCalled();
			expect(mockEmailOTPClient).toHaveBeenCalled();
		});
	});
});
