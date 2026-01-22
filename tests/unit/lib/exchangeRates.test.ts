import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	clearExchangeRateCache,
	convertPrice,
	getCurrencyFromLocale,
	getExchangeRates,
	getUsdExchangeRate,
} from "../../../src/lib/exchangeRates";

// Mock fetch globally
const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

// Mock exchange rate API response
const mockExchangeRateResponse = {
	base: "USD",
	rates: {
		USD: 1,
		EUR: 0.92,
		GBP: 0.79,
		JPY: 149.5,
		CAD: 1.36,
		AUD: 1.53,
		INR: 83.12,
		CNY: 7.24,
		BRL: 4.97,
	},
};

describe("Exchange Rates", () => {
	beforeEach(() => {
		clearExchangeRateCache();
		mockFetch.mockReset();
	});

	afterEach(() => {
		vi.clearAllMocks();
	});

	describe("getCurrencyFromLocale", () => {
		it("should return correct currency for exact locale match", () => {
			expect(getCurrencyFromLocale("en-US")).toBe("USD");
			expect(getCurrencyFromLocale("en-GB")).toBe("GBP");
			expect(getCurrencyFromLocale("ja-JP")).toBe("JPY");
			expect(getCurrencyFromLocale("de-DE")).toBe("EUR");
			expect(getCurrencyFromLocale("fr-FR")).toBe("EUR");
			expect(getCurrencyFromLocale("pt-BR")).toBe("BRL");
		});

		it("should return currency based on language prefix when exact match not found", () => {
			// "en" should match "en-US" and return USD
			expect(getCurrencyFromLocale("en")).toBe("USD");
			// "de" should match "de-DE" and return EUR
			expect(getCurrencyFromLocale("de")).toBe("EUR");
		});

		it("should default to USD for unknown locales", () => {
			expect(getCurrencyFromLocale("xx-XX")).toBe("USD");
			expect(getCurrencyFromLocale("unknown")).toBe("USD");
			expect(getCurrencyFromLocale("")).toBe("USD");
		});

		it("should handle various European locales correctly", () => {
			expect(getCurrencyFromLocale("nl-NL")).toBe("EUR");
			expect(getCurrencyFromLocale("it-IT")).toBe("EUR");
			expect(getCurrencyFromLocale("es-ES")).toBe("EUR");
			expect(getCurrencyFromLocale("fi-FI")).toBe("EUR");
		});

		it("should handle Asian locales correctly", () => {
			expect(getCurrencyFromLocale("zh-CN")).toBe("CNY");
			expect(getCurrencyFromLocale("zh-TW")).toBe("TWD");
			expect(getCurrencyFromLocale("ko-KR")).toBe("KRW");
			expect(getCurrencyFromLocale("th-TH")).toBe("THB");
		});
	});

	describe("getExchangeRates", () => {
		it("should fetch exchange rates from API", async () => {
			mockFetch.mockResolvedValueOnce({
				ok: true,
				json: () => Promise.resolve(mockExchangeRateResponse),
			});

			const rates = await getExchangeRates();

			expect(mockFetch).toHaveBeenCalledWith(
				"https://api.exchangerate-api.com/v4/latest/USD",
			);
			expect(rates).not.toBeNull();
			expect(rates?.baseCurrency).toBe("USD");
			expect(rates?.rates.EUR).toBe(0.92);
			expect(rates?.rates.JPY).toBe(149.5);
		});

		it("should cache exchange rates and not fetch again within cache duration", async () => {
			mockFetch.mockResolvedValue({
				ok: true,
				json: () => Promise.resolve(mockExchangeRateResponse),
			});

			// First call
			await getExchangeRates();
			expect(mockFetch).toHaveBeenCalledTimes(1);

			// Second call should use cache
			await getExchangeRates();
			expect(mockFetch).toHaveBeenCalledTimes(1);
		});

		it("should return null and handle API errors gracefully", async () => {
			mockFetch.mockResolvedValueOnce({
				ok: false,
				status: 500,
			});

			const rates = await getExchangeRates();
			expect(rates).toBeNull();
		});

		it("should return null and handle network errors gracefully", async () => {
			mockFetch.mockRejectedValueOnce(new Error("Network error"));

			const rates = await getExchangeRates();
			expect(rates).toBeNull();
		});
	});

	describe("convertPrice", () => {
		beforeEach(() => {
			mockFetch.mockResolvedValue({
				ok: true,
				json: () => Promise.resolve(mockExchangeRateResponse),
			});
		});

		it("should return same amount when currencies are identical", async () => {
			const result = await convertPrice(2900, "USD", "USD");

			expect(result).not.toBeNull();
			expect(result?.amount).toBe(2900);
			expect(result?.currency).toBe("USD");
			expect(result?.exchangeRate).toBe(1);
		});

		it("should handle case-insensitive currency codes", async () => {
			const result = await convertPrice(2900, "usd", "USD");

			expect(result).not.toBeNull();
			expect(result?.amount).toBe(2900);
			expect(result?.exchangeRate).toBe(1);
		});

		it("should convert USD to EUR correctly", async () => {
			const result = await convertPrice(2900, "USD", "EUR");

			expect(result).not.toBeNull();
			expect(result?.currency).toBe("EUR");
			// 2900 * 0.92 = 2668
			expect(result?.amount).toBe(2668);
			expect(result?.originalAmount).toBe(2900);
			expect(result?.originalCurrency).toBe("USD");
			expect(result?.exchangeRate).toBe(0.92);
		});

		it("should convert USD to JPY correctly", async () => {
			const result = await convertPrice(2900, "USD", "JPY");

			expect(result).not.toBeNull();
			expect(result?.currency).toBe("JPY");
			// 2900 * 149.5 = 433550
			expect(result?.amount).toBe(433550);
			expect(result?.exchangeRate).toBe(149.5);
		});

		it("should convert EUR to USD correctly (reverse conversion)", async () => {
			const result = await convertPrice(2668, "EUR", "USD");

			expect(result).not.toBeNull();
			expect(result?.currency).toBe("USD");
			// 2668 / 0.92 ≈ 2900
			expect(result?.amount).toBe(2900);
		});

		it("should convert EUR to JPY correctly (cross-rate)", async () => {
			const result = await convertPrice(1000, "EUR", "JPY");

			expect(result).not.toBeNull();
			expect(result?.currency).toBe("JPY");
			// 1000 * (149.5 / 0.92) ≈ 162500
			expect(result?.amount).toBe(162500);
		});

		it("should return null for unknown currency codes", async () => {
			const result = await convertPrice(2900, "USD", "XYZ");

			expect(result).toBeNull();
		});

		it("should return null when exchange rates cannot be fetched", async () => {
			clearExchangeRateCache();
			mockFetch.mockReset();
			mockFetch.mockRejectedValueOnce(new Error("Network error"));

			const result = await convertPrice(2900, "USD", "EUR");

			expect(result).toBeNull();
		});

		it("should round converted amounts to whole numbers (cents)", async () => {
			// Test that we get whole number cents, not floating point
			const result = await convertPrice(100, "USD", "EUR");

			expect(result).not.toBeNull();
			expect(Number.isInteger(result?.amount)).toBe(true);
		});
	});

	describe("getUsdExchangeRate", () => {
		beforeEach(() => {
			mockFetch.mockResolvedValue({
				ok: true,
				json: () => Promise.resolve(mockExchangeRateResponse),
			});
		});

		it("should return 1 for USD", async () => {
			const rate = await getUsdExchangeRate("USD");
			expect(rate).toBe(1);
		});

		it("should return exchange rate for valid currency", async () => {
			const rate = await getUsdExchangeRate("EUR");
			expect(rate).toBe(0.92);
		});

		it("should return exchange rate for JPY", async () => {
			const rate = await getUsdExchangeRate("JPY");
			expect(rate).toBe(149.5);
		});

		it("should handle case-insensitive currency codes", async () => {
			const rate = await getUsdExchangeRate("eur");
			expect(rate).toBe(0.92);
		});

		it("should return null for unknown currency", async () => {
			const rate = await getUsdExchangeRate("XYZ");
			expect(rate).toBeNull();
		});

		it("should return null when exchange rates cannot be fetched", async () => {
			clearExchangeRateCache();
			mockFetch.mockReset();
			mockFetch.mockRejectedValueOnce(new Error("Network error"));

			const rate = await getUsdExchangeRate("EUR");
			expect(rate).toBeNull();
		});
	});
});
