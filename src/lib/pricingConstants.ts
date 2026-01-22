// Supported currencies for fixed pricing (18 total)
export const SUPPORTED_CURRENCIES = [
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
] as const;

export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

// Zero-decimal currencies (no cents/subunits) - prices are in whole units
export const ZERO_DECIMAL_CURRENCIES = ["JPY", "KRW"];

/**
 * Check if a currency is zero-decimal (no subunits like cents)
 * For these currencies, prices are in whole units (e.g., yen, won)
 */
export function isZeroDecimalCurrency(currency: string): boolean {
	return ZERO_DECIMAL_CURRENCIES.includes(currency.toUpperCase());
}

/**
 * Check if a currency is supported for fixed pricing
 */
export function isSupportedCurrency(
	currency: string,
): currency is SupportedCurrency {
	return SUPPORTED_CURRENCIES.includes(
		currency.toUpperCase() as SupportedCurrency,
	);
}
