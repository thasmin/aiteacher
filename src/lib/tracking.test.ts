import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { _resetTracking, initTracking } from "./tracking";

// Mock logrocket module
vi.mock("logrocket", () => ({
	default: {
		init: vi.fn(),
		identify: vi.fn(),
		track: vi.fn(),
	},
}));

describe("tracking.ts", () => {
	beforeEach(() => {
		_resetTracking();

		// Mock DOM methods
		vi.stubGlobal("document", {
			createElement: vi.fn(() => ({
				async: false,
				src: "",
			})),
			head: {
				appendChild: vi.fn(),
			},
			getElementsByTagName: vi.fn(() => [
				{
					parentNode: {
						insertBefore: vi.fn(),
					},
				},
			]),
		});

		vi.stubGlobal("window", {
			dataLayer: undefined,
			fbq: undefined,
			_fbq: undefined,
		});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	describe("initTracking", () => {
		it("should create and append GTM script", async () => {
			await initTracking();

			expect(document.createElement).toHaveBeenCalledWith("script");
			expect(document.head.appendChild).toHaveBeenCalled();
		});

		it("should initialize dataLayer", async () => {
			await initTracking();

			expect(window.dataLayer).toBeDefined();
			expect(Array.isArray(window.dataLayer)).toBe(true);
		});

		it("should initialize Facebook Pixel", async () => {
			await initTracking();

			expect(window.fbq).toBeDefined();
			expect(typeof window.fbq).toBe("function");
		});

		it("should not re-initialize fbq if already present", async () => {
			const existingFbq = vi.fn();
			window.fbq = existingFbq as unknown as typeof window.fbq;

			await initTracking();

			expect(window.fbq).toBe(existingFbq);
		});

		it("should do nothing if window is undefined", async () => {
			vi.stubGlobal("window", undefined);

			// Should not throw
			await expect(initTracking()).resolves.not.toThrow();
		});
	});
});
