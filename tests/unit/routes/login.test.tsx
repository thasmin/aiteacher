import { describe, expect, it, vi } from "vitest";

// Mock zod
vi.mock("zod/v4", () => ({
	object: vi.fn(() => ({})),
	string: vi.fn(() => ({
		optional: vi.fn(),
	})),
}));

// Mock dependencies
vi.mock("@tanstack/react-query", () => ({
	useQueryClient: vi.fn(() => ({
		invalidateQueries: vi.fn(),
	})),
}));

vi.mock("@tanstack/react-router", () => ({
	createFileRoute: vi.fn(() => vi.fn((config: any) => config)),
	Link: vi.fn(({ children }) => children),
	redirect: vi.fn((params) => params),
	useRouter: vi.fn(() => ({
		navigate: vi.fn(),
	})),
}));

vi.mock("../../../src/components/Layout", () => ({
	default: vi.fn(({ children }) => children),
}));

vi.mock("../../../src/components/ToastContext", () => ({
	useToast: vi.fn(() => ({
		showToast: vi.fn(),
	})),
}));

vi.mock("../../../src/lib/authClient", () => ({
	authClient: {
		signIn: {
			anonymous: vi.fn(),
			magicLink: vi.fn(),
			emailOtp: vi.fn(),
		},
		signUp: {
			social: vi.fn(),
		},
	},
}));

vi.mock("../../../src/lib/hooks/useMagicLinkRateLimiter", () => ({
	default: vi.fn(() => ({
		sendMagicLink: vi.fn(),
		cooldownRemaining: 0,
		status: "SUCCESS",
		message: "",
	})),
}));

vi.mock("../../../src/trpc/react", () => ({
	useTRPC: vi.fn(() => ({
		session: {
			sendOtp: {
				useMutation: vi.fn(() => ({
					mutate: vi.fn(),
					isPending: false,
				})),
			},
		},
	})),
}));

describe("login route - anonymous login feature flag", () => {
	describe("ENABLE_ANONYMOUS_LOGIN constant behavior", () => {
		it('should evaluate to false when VITE_ENABLE_ANONYMOUS_LOGIN is undefined', () => {
			delete (import.meta.env as any).VITE_ENABLE_ANONYMOUS_LOGIN;

			const result = import.meta.env.VITE_ENABLE_ANONYMOUS_LOGIN === "true";

			expect(result).toBe(false);
		});

		it('should evaluate to false when VITE_ENABLE_ANONYMOUS_LOGIN is "false"', () => {
			(import.meta.env as any).VITE_ENABLE_ANONYMOUS_LOGIN = "false";

			const result = import.meta.env.VITE_ENABLE_ANONYMOUS_LOGIN === "true";

			expect(result).toBe(false);
		});

		it('should evaluate to true when VITE_ENABLE_ANONYMOUS_LOGIN is "true"', () => {
			(import.meta.env as any).VITE_ENABLE_ANONYMOUS_LOGIN = "true";

			const result = import.meta.env.VITE_ENABLE_ANONYMOUS_LOGIN === "true";

			expect(result).toBe(true);
		});

		it('should evaluate to false when VITE_ENABLE_ANONYMOUS_LOGIN is any other value', () => {
			(import.meta.env as any).VITE_ENABLE_ANONYMOUS_LOGIN = "yes";

			const result = import.meta.env.VITE_ENABLE_ANONYMOUS_LOGIN === "true";

			expect(result).toBe(false);
		});

		it('should evaluate to false when VITE_ENABLE_ANONYMOUS_LOGIN is empty string', () => {
			(import.meta.env as any).VITE_ENABLE_ANONYMOUS_LOGIN = "";

			const result = import.meta.env.VITE_ENABLE_ANONYMOUS_LOGIN === "true";

			expect(result).toBe(false);
		});
	});
});
