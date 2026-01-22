import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	EXCHANGE_RATE_THRESHOLD,
	isSupportedCurrency,
	isZeroDecimalCurrency,
	roundToPsychologicalPrice,
	SUPPORTED_CURRENCIES,
	ZERO_DECIMAL_CURRENCIES,
} from "../../../src/lib/pricing";

// Mock the database module
vi.mock("../../../src/lib/db/db", () => ({
	default: {
		selectFrom: vi.fn().mockReturnThis(),
		insertInto: vi.fn().mockReturnThis(),
		select: vi.fn().mockReturnThis(),
		where: vi.fn().mockReturnThis(),
		values: vi.fn().mockReturnThis(),
		onConflict: vi.fn().mockReturnThis(),
		execute: vi.fn().mockResolvedValue([]),
		executeTakeFirst: vi.fn().mockResolvedValue(null),
	},
}));

// Mock exchange rates
vi.mock("../../../src/lib/exchangeRates", () => ({
	getExchangeRates: vi.fn().mockResolvedValue({
		baseCurrency: "USD",
		rates: {
			USD: 1,
			EUR: 0.92,
			GBP: 0.79,
			CAD: 1.36,
			AUD: 1.53,
			JPY: 149.5,
			INR: 83.12,
			BRL: 4.97,
			MXN: 17.15,
			CHF: 0.88,
			CNY: 7.24,
			KRW: 1330,
			SGD: 1.34,
			NZD: 1.64,
			SEK: 10.45,
			NOK: 10.72,
			DKK: 6.87,
			PLN: 4.02,
		},
		cachedAt: Date.now(),
	}),
}));

describe("Pricing", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	afterEach(() => {
		vi.clearAllMocks();
	});

	describe("SUPPORTED_CURRENCIES", () => {
		it("should contain exactly 18 currencies", () => {
			expect(SUPPORTED_CURRENCIES.length).toBe(18);
		});

		it("should include all expected currencies", () => {
			const expected = [
				"USD",
				"EUR",
				"GBP",
				"CAD",
				"AUD",
				"JPY",
				"INR",
				"BRL",
				"MXN",
				"CHF",
				"CNY",
				"KRW",
				"SGD",
				"NZD",
				"SEK",
				"NOK",
				"DKK",
				"PLN",
			];
			expect(SUPPORTED_CURRENCIES).toEqual(expected);
		});
	});

	describe("isSupportedCurrency", () => {
		it("should return true for supported currencies", () => {
			expect(isSupportedCurrency("USD")).toBe(true);
			expect(isSupportedCurrency("EUR")).toBe(true);
			expect(isSupportedCurrency("JPY")).toBe(true);
			expect(isSupportedCurrency("INR")).toBe(true);
		});

		it("should return true for lowercase supported currencies", () => {
			expect(isSupportedCurrency("usd")).toBe(true);
			expect(isSupportedCurrency("eur")).toBe(true);
		});

		it("should return false for unsupported currencies", () => {
			expect(isSupportedCurrency("XYZ")).toBe(false);
			expect(isSupportedCurrency("RUB")).toBe(false);
			expect(isSupportedCurrency("TWD")).toBe(false);
		});
	});

	describe("roundToPsychologicalPrice", () => {
		describe("standard currencies (USD, EUR, GBP, etc.)", () => {
			it("should round to nearest whole dollar/euro amount", () => {
				// $29.00 in cents -> $29.00
				expect(roundToPsychologicalPrice(2900, "USD")).toBe(2900);

				// €26.68 in cents -> €27.00
				expect(roundToPsychologicalPrice(2668, "EUR")).toBe(2700);

				// £22.91 in pence -> £23.00
				expect(roundToPsychologicalPrice(2291, "GBP")).toBe(2300);
			});

			it("should round down when closer to lower value", () => {
				// $27.30 -> $27.00
				expect(roundToPsychologicalPrice(2730, "USD")).toBe(2700);
			});

			it("should round up when closer to higher value", () => {
				// $27.70 -> $28.00
				expect(roundToPsychologicalPrice(2770, "USD")).toBe(2800);
			});
		});

		describe("zero-decimal currencies (JPY, KRW)", () => {
			it("should round JPY to nearest 100", () => {
				// ¥4335.50 -> ¥4300
				expect(roundToPsychologicalPrice(4336, "JPY")).toBe(4300);

				// ¥4350 -> ¥4400
				expect(roundToPsychologicalPrice(4350, "JPY")).toBe(4400);

				// ¥4380 -> ¥4400
				expect(roundToPsychologicalPrice(4380, "JPY")).toBe(4400);
			});

			it("should round KRW to nearest 100", () => {
				// ₩38570 -> ₩38600
				expect(roundToPsychologicalPrice(38570, "KRW")).toBe(38600);

				// ₩38520 -> ₩38500
				expect(roundToPsychologicalPrice(38520, "KRW")).toBe(38500);
			});
		});

		describe("high-value currencies (INR)", () => {
			it("should round INR to nearest 100 rupees (10000 paise)", () => {
				// ₹2410.48 in paise -> ₹2400.00
				expect(roundToPsychologicalPrice(241048, "INR")).toBe(240000);

				// ₹2450 in paise -> ₹2500
				expect(roundToPsychologicalPrice(245000, "INR")).toBe(250000);
			});
		});

		describe("case insensitivity", () => {
			it("should handle lowercase currency codes", () => {
				expect(roundToPsychologicalPrice(2668, "eur")).toBe(2700);
				expect(roundToPsychologicalPrice(4336, "jpy")).toBe(4300);
				expect(roundToPsychologicalPrice(241048, "inr")).toBe(240000);
			});
		});
	});

	describe("EXCHANGE_RATE_THRESHOLD", () => {
		it("should be 0.1 (10%)", () => {
			expect(EXCHANGE_RATE_THRESHOLD).toBe(0.1);
		});
	});

	describe("ZERO_DECIMAL_CURRENCIES", () => {
		it("should contain JPY and KRW", () => {
			expect(ZERO_DECIMAL_CURRENCIES).toContain("JPY");
			expect(ZERO_DECIMAL_CURRENCIES).toContain("KRW");
		});
	});

	describe("isZeroDecimalCurrency", () => {
		it("should return true for JPY and KRW", () => {
			expect(isZeroDecimalCurrency("JPY")).toBe(true);
			expect(isZeroDecimalCurrency("KRW")).toBe(true);
		});

		it("should return true for lowercase currency codes", () => {
			expect(isZeroDecimalCurrency("jpy")).toBe(true);
			expect(isZeroDecimalCurrency("krw")).toBe(true);
		});

		it("should return false for decimal currencies", () => {
			expect(isZeroDecimalCurrency("USD")).toBe(false);
			expect(isZeroDecimalCurrency("EUR")).toBe(false);
			expect(isZeroDecimalCurrency("GBP")).toBe(false);
		});
	});
});
