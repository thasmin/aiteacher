import { beforeEach, describe, expect, it, vi } from "vitest";

describe("tracking.ts exports", () => {
	describe("with PROD=false (test environment)", () => {
		let facebookPixel: string;
		let googleTag: string;
		let gtmTag: Record<string, unknown>;

		beforeEach(async () => {
			vi.stubEnv("PROD", false);
			vi.resetModules();
			const tracking = await import("./tracking");
			facebookPixel = tracking.facebookPixel;
			googleTag = tracking.googleTag;
			gtmTag = tracking.gtmTag;
		});

		describe("facebookPixel", () => {
			it("should be an empty string", () => {
				expect(typeof facebookPixel).toBe("string");
				expect(facebookPixel).toBe("");
			});
		});

		describe("gtmTag", () => {
			it("should be an empty object", () => {
				expect(typeof gtmTag).toBe("object");
				expect(gtmTag).toEqual({});
			});
		});

		describe("googleTag", () => {
			it("should be an empty string", () => {
				expect(typeof googleTag).toBe("string");
				expect(googleTag).toBe("");
			});
		});
	});

	describe("with PROD=true (production environment)", () => {
		let facebookPixel: string;
		let googleTag: string;
		let gtmTag: Record<string, unknown>;

		beforeEach(async () => {
			vi.stubEnv("PROD", true);
			vi.resetModules();
			const tracking = await import("./tracking");
			facebookPixel = tracking.facebookPixel;
			googleTag = tracking.googleTag;
			gtmTag = tracking.gtmTag;
		});

		describe("facebookPixel", () => {
			it("should be a non-empty string with Facebook Pixel code", () => {
				expect(typeof facebookPixel).toBe("string");
				expect(facebookPixel.length).toBeGreaterThan(0);
			});

			it("should contain Facebook Pixel initialization code", () => {
				expect(facebookPixel).toContain("fbq");
				expect(facebookPixel).toContain("init");
				expect(facebookPixel).toContain("1075861671324242");
				expect(facebookPixel).toContain("fbq('track', 'PageView')");
				expect(facebookPixel).toContain(
					"https://connect.facebook.net/en_US/fbevents.js",
				);
			});

			it("should contain proper function definition for fbq", () => {
				expect(facebookPixel).toContain("function(f,b,e,v,n,t,s)");
				expect(facebookPixel).toContain("n.callMethod");
				expect(facebookPixel).toContain("n.queue");
			});

			it("should contain async script loading", () => {
				expect(facebookPixel).toContain("t.async");
				expect(facebookPixel).toContain("s.parentNode.insertBefore(t,s)");
			});
		});

		describe("gtmTag", () => {
			it("should be an object with async and src properties", () => {
				expect(typeof gtmTag).toBe("object");
				expect(gtmTag).toHaveProperty("async");
				expect(gtmTag).toHaveProperty("src");
			});

			it("should have async set to true", () => {
				expect(gtmTag.async).toBe(true);
				expect(typeof gtmTag.async).toBe("boolean");
			});

			it("should have valid GTM URL with correct ID", () => {
				expect(gtmTag.src).toBe(
					"https://www.googletagmanager.com/gtag/js?id=AW-1044703253",
				);
				expect(gtmTag.src).toMatch(/AW-\d+/);
			});
		});

		describe("googleTag", () => {
			it("should be a non-empty string with gtag code", () => {
				expect(typeof googleTag).toBe("string");
				expect(googleTag.length).toBeGreaterThan(0);
			});

			it("should contain gtag initialization and configuration", () => {
				expect(googleTag).toContain("window.dataLayer");
				expect(googleTag).toContain("function gtag()");
				expect(googleTag).toContain("dataLayer.push(arguments)");
				expect(googleTag).toContain("gtag('js', new Date())");
				expect(googleTag).toContain("gtag('config', 'AW-1044703253')");
			});

			it("should initialize dataLayer as array", () => {
				expect(googleTag).toContain(
					"window.dataLayer = window.dataLayer || []",
				);
			});

			it("should have correct Google Ads ID", () => {
				expect(googleTag).toContain("AW-1044703253");
			});
		});
	});
});
