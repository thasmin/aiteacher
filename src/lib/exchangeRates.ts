import { notifyBugsnag } from "../../postgres/utils";
import { toError } from "./errors";

// Cache exchange rates for 1 hour
const CACHE_DURATION = 1000 * 60 * 60;

interface ExchangeRateCache {
	rates: Record<string, number>;
	baseCurrency: string;
	cachedAt: number;
}

let exchangeRateCache: ExchangeRateCache | null = null;

// Map of locale to currency code
const LOCALE_TO_CURRENCY: Record<string, string> = {
	"en-US": "USD",
	"en-GB": "GBP",
	"en-AU": "AUD",
	"en-CA": "CAD",
	"en-NZ": "NZD",
	"en-IE": "EUR",
	"de-DE": "EUR",
	"de-AT": "EUR",
	"fr-FR": "EUR",
	"fr-BE": "EUR",
	"fr-CA": "CAD",
	"es-ES": "EUR",
	"es-MX": "MXN",
	"it-IT": "EUR",
	"nl-NL": "EUR",
	"nl-BE": "EUR",
	"pt-PT": "EUR",
	"pt-BR": "BRL",
	"ja-JP": "JPY",
	"ko-KR": "KRW",
	"zh-CN": "CNY",
	"zh-TW": "TWD",
	"zh-HK": "HKD",
	"pl-PL": "PLN",
	"sv-SE": "SEK",
	"da-DK": "DKK",
	"nb-NO": "NOK",
	"fi-FI": "EUR",
	"ru-RU": "RUB",
	"tr-TR": "TRY",
	"th-TH": "THB",
	"vi-VN": "VND",
	"id-ID": "IDR",
	"ms-MY": "MYR",
	"hi-IN": "INR",
	"ar-SA": "SAR",
	"ar-AE": "AED",
	"he-IL": "ILS",
	"cs-CZ": "CZK",
	"hu-HU": "HUF",
	"ro-RO": "RON",
	"bg-BG": "BGN",
	"uk-UA": "UAH",
	"el-GR": "EUR",
	"sk-SK": "EUR",
	"hr-HR": "EUR",
	"sl-SI": "EUR",
	"et-EE": "EUR",
	"lv-LV": "EUR",
	"lt-LT": "EUR",
};

export const getCurrencyFromLocale = (locale: string): string => {
	// Try exact match first
	if (LOCALE_TO_CURRENCY[locale]) {
		return LOCALE_TO_CURRENCY[locale];
	}

	// Try language-only match (e.g., "en" from "en-US")
	const language = locale.split("-")[0];
	for (const [key, currency] of Object.entries(LOCALE_TO_CURRENCY)) {
		if (key.startsWith(`${language}-`)) {
			return currency;
		}
	}

	// Default to USD
	return "USD";
};

/**
 * Fetches exchange rates from exchangerate-api.com using USD as the base currency.
 * Returns rates already relative to USD, which are cached for reuse.
 */
async function fetchExchangeRates(): Promise<ExchangeRateCache | null> {
	try {
		// Use exchangerate-api.com free tier (no API key needed for USD base)
		const response = await fetch(
			"https://api.exchangerate-api.com/v4/latest/USD",
		);

		if (!response.ok) {
			throw new Error(`Exchange rate API returned ${response.status}`);
		}

		const data = (await response.json()) as {
			base: string;
			rates: Record<string, number>;
		};

		return {
			rates: data.rates,
			baseCurrency: data.base,
			cachedAt: Date.now(),
		};
	} catch (error) {
		notifyBugsnag("Failed to fetch exchange rates", toError(error));
		return null;
	}
}

export async function getExchangeRates(): Promise<ExchangeRateCache | null> {
	// Return cached rates if still valid
	if (
		exchangeRateCache &&
		Date.now() - exchangeRateCache.cachedAt < CACHE_DURATION
	) {
		return exchangeRateCache;
	}

	// Fetch new rates
	const newRates = await fetchExchangeRates();
	if (newRates) {
		exchangeRateCache = newRates;
	}

	return exchangeRateCache;
}

export interface ConvertedPrice {
	amount: number;
	currency: string;
	originalAmount: number;
	originalCurrency: string;
	exchangeRate: number;
}

/**
 * Converts a price from one currency to another
 * @param amount - The amount in the smallest currency unit (e.g., cents)
 * @param fromCurrency - The source currency code (e.g., "USD")
 * @param toCurrency - The target currency code (e.g., "EUR")
 * @returns The converted price info, or null if conversion failed
 */
export async function convertPrice(
	amount: number,
	fromCurrency: string,
	toCurrency: string,
): Promise<ConvertedPrice | null> {
	// No conversion needed if same currency
	if (fromCurrency.toUpperCase() === toCurrency.toUpperCase()) {
		return {
			amount,
			currency: toCurrency.toUpperCase(),
			originalAmount: amount,
			originalCurrency: fromCurrency.toUpperCase(),
			exchangeRate: 1,
		};
	}

	const rates = await getExchangeRates();
	if (!rates) {
		return null;
	}

	const fromUpper = fromCurrency.toUpperCase();
	const toUpper = toCurrency.toUpperCase();

	// Our rates are USD-based
	let exchangeRate: number;

	if (fromUpper === "USD") {
		// Direct conversion from USD
		exchangeRate = rates.rates[toUpper];
	} else if (toUpper === "USD") {
		// Convert to USD
		const fromRate = rates.rates[fromUpper];
		if (!fromRate) return null;
		exchangeRate = 1 / fromRate;
	} else {
		// Cross-rate conversion: from -> USD -> to
		const fromRate = rates.rates[fromUpper];
		const toRate = rates.rates[toUpper];
		if (!fromRate || !toRate) return null;
		exchangeRate = toRate / fromRate;
	}

	if (!exchangeRate) {
		return null;
	}

	// Convert the amount
	const convertedAmount = Math.round(amount * exchangeRate);

	return {
		amount: convertedAmount,
		currency: toUpper,
		originalAmount: amount,
		originalCurrency: fromUpper,
		exchangeRate,
	};
}

/**
 * Gets the exchange rate from USD to a target currency
 * @param toCurrency - The target currency code (e.g., "EUR")
 * @returns The exchange rate from USD to target currency, or null if not available
 */
export async function getUsdExchangeRate(
	toCurrency: string,
): Promise<number | null> {
	const toUpper = toCurrency.toUpperCase();

	if (toUpper === "USD") {
		return 1;
	}

	const rates = await getExchangeRates();
	if (!rates) {
		return null;
	}

	return rates.rates[toUpper] ?? null;
}

/**
 * Clears the exchange rate cache (useful for testing)
 */
export function clearExchangeRateCache(): void {
	exchangeRateCache = null;
}
