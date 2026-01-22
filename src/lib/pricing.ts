import { notifyBugsnag } from "../../postgres/utils";
import db from "./db/db";
import { toError } from "./errors";
import { getExchangeRates } from "./exchangeRates";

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

// High-value currencies where rounding to 100s makes sense
const HIGH_VALUE_CURRENCIES = ["INR"];

// Zero-decimal currencies (no cents/subunits) - prices are in whole units
export const ZERO_DECIMAL_CURRENCIES = ["JPY", "KRW"];

// Threshold for triggering price updates (10% change)
export const EXCHANGE_RATE_THRESHOLD = 0.1;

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

/**
 * Check if a currency is zero-decimal (no subunits like cents)
 * For these currencies, prices are in whole units (e.g., yen, won)
 */
export function isZeroDecimalCurrency(currency: string): boolean {
	return ZERO_DECIMAL_CURRENCIES.includes(currency.toUpperCase());
}

/**
 * Round a price to a psychologically attractive number
 * @param amount - Price in smallest currency unit (e.g., cents for USD, yen for JPY)
 * @param currency - Currency code
 * @returns Rounded price in smallest currency unit
 */
export function roundToPsychologicalPrice(
	amount: number,
	currency: string,
): number {
	const upperCurrency = currency.toUpperCase();

	// High-value currencies: round to nearest 100 units (e.g., ₹2400 not ₹2410)
	if (HIGH_VALUE_CURRENCIES.includes(upperCurrency)) {
		return Math.round(amount / 10000) * 10000;
	}

	// Standard and zero-decimal currencies: round to nearest whole unit
	// For USD/EUR: 2668 cents → 2700 cents (€27)
	// For JPY/KRW: 4336 yen → 4300 yen (rounds to nearest 100)
	return Math.round(amount / 100) * 100;
}

export interface FixedPrice {
	price: number;
	currency: string;
	exchangeRate: number;
	basePrice: number;
	updatedAt: Date;
}

/**
 * Get a fixed price for a title in a specific currency
 * @param titleId - The title ID
 * @param currency - The currency code
 * @returns Fixed price if available, null otherwise
 */
export async function getFixedPrice(
	titleId: number,
	currency: string,
): Promise<FixedPrice | null> {
	const upperCurrency = currency.toUpperCase();

	if (!isSupportedCurrency(upperCurrency)) {
		return null;
	}

	try {
		const priceRecord = await db
			.selectFrom("titlePrices")
			.select(["price", "currency", "exchangeRate", "basePrice", "updatedAt"])
			.where("titleId", "=", titleId)
			.where("currency", "=", upperCurrency)
			.executeTakeFirst();

		if (!priceRecord) {
			return null;
		}

		return {
			price: priceRecord.price,
			currency: priceRecord.currency,
			exchangeRate: Number(priceRecord.exchangeRate),
			basePrice: priceRecord.basePrice,
			updatedAt: new Date(priceRecord.updatedAt),
		};
	} catch (error) {
		notifyBugsnag(
			`Error fetching fixed price for title ${titleId}, currency ${currency}`,
			toError(error),
		);
		return null;
	}
}

/**
 * Get all fixed prices for a title
 * @param titleId - The title ID
 * @returns Map of currency to fixed price
 */
export async function getAllFixedPrices(
	titleId: number,
): Promise<Map<string, FixedPrice>> {
	const prices = new Map<string, FixedPrice>();

	try {
		const priceRecords = await db
			.selectFrom("titlePrices")
			.select(["price", "currency", "exchangeRate", "basePrice", "updatedAt"])
			.where("titleId", "=", titleId)
			.execute();

		for (const record of priceRecords) {
			prices.set(record.currency, {
				price: record.price,
				currency: record.currency,
				exchangeRate: Number(record.exchangeRate),
				basePrice: record.basePrice,
				updatedAt: new Date(record.updatedAt),
			});
		}
	} catch (error) {
		notifyBugsnag(
			`Error fetching all fixed prices for title ${titleId}`,
			toError(error),
		);
	}

	return prices;
}

/**
 * Calculate and update all currency prices for a title
 * @param titleId - The title ID
 * @returns Number of prices updated
 */
export async function updateTitlePrices(titleId: number): Promise<number> {
	try {
		// Get the title's base price (in USD)
		const title = await db
			.selectFrom("titles")
			.select(["price", "currency"])
			.where("id", "=", titleId)
			.executeTakeFirst();

		if (!title) {
			throw new Error(`Title ${titleId} not found`);
		}

		// Get current exchange rates
		const rates = await getExchangeRates();
		if (!rates) {
			throw new Error("Failed to fetch exchange rates");
		}

		// Title price is the base price in its currency (assumed USD)
		const basePrice = title.price;
		const baseCurrency = title.currency.toUpperCase();
		const now = new Date();

		// Calculate all prices first, then batch insert
		const pricesToUpsert: Array<{
			titleId: number;
			currency: string;
			price: number;
			exchangeRate: number;
			basePrice: number;
			updatedAt: Date;
		}> = [];

		for (const targetCurrency of SUPPORTED_CURRENCIES) {
			// Calculate exchange rate from base currency to target
			let exchangeRate: number;

			if (targetCurrency === baseCurrency) {
				exchangeRate = 1;
			} else if (baseCurrency === "USD") {
				exchangeRate = rates.rates[targetCurrency];
			} else if (targetCurrency === "USD") {
				const baseRate = rates.rates[baseCurrency];
				if (!baseRate) continue;
				exchangeRate = 1 / baseRate;
			} else {
				// Cross-rate conversion
				const baseRate = rates.rates[baseCurrency];
				const targetRate = rates.rates[targetCurrency];
				if (!baseRate || !targetRate) continue;
				exchangeRate = targetRate / baseRate;
			}

			if (!exchangeRate) continue;

			// Calculate converted price and round to psychological price
			const rawConvertedPrice = Math.round(basePrice * exchangeRate);
			const roundedPrice = roundToPsychologicalPrice(
				rawConvertedPrice,
				targetCurrency,
			);

			pricesToUpsert.push({
				titleId,
				currency: targetCurrency,
				price: roundedPrice,
				exchangeRate: exchangeRate,
				basePrice: basePrice,
				updatedAt: now,
			});
		}

		if (pricesToUpsert.length === 0) {
			return 0;
		}

		// Batch upsert all prices in a single query
		await db
			.insertInto("titlePrices")
			.values(pricesToUpsert)
			.onConflict((oc) =>
				oc.columns(["titleId", "currency"]).doUpdateSet((eb) => ({
					price: eb.ref("excluded.price"),
					exchangeRate: eb.ref("excluded.exchangeRate"),
					basePrice: eb.ref("excluded.basePrice"),
					updatedAt: eb.ref("excluded.updatedAt"),
				})),
			)
			.execute();

		return pricesToUpsert.length;
	} catch (error) {
		notifyBugsnag(`Error updating prices for title ${titleId}`, toError(error));
		throw error;
	}
}

/**
 * Check if a title's prices need updating based on exchange rate changes
 * @param titleId - The title ID
 * @returns Array of currencies that need updating
 */
export async function checkPricesNeedUpdate(
	titleId: number,
): Promise<string[]> {
	const currenciesNeedingUpdate: string[] = [];

	try {
		// Get the title's base price
		const title = await db
			.selectFrom("titles")
			.select(["price", "currency"])
			.where("id", "=", titleId)
			.executeTakeFirst();

		if (!title) {
			return [];
		}

		// Get current exchange rates
		const rates = await getExchangeRates();
		if (!rates) {
			return [];
		}

		const baseCurrency = title.currency.toUpperCase();

		// Get existing prices
		const existingPrices = await getAllFixedPrices(titleId);

		for (const targetCurrency of SUPPORTED_CURRENCIES) {
			const existingPrice = existingPrices.get(targetCurrency);

			// If no existing price, needs update
			if (!existingPrice) {
				currenciesNeedingUpdate.push(targetCurrency);
				continue;
			}

			// Calculate current exchange rate
			let currentRate: number;

			if (targetCurrency === baseCurrency) {
				currentRate = 1;
			} else if (baseCurrency === "USD") {
				currentRate = rates.rates[targetCurrency];
			} else if (targetCurrency === "USD") {
				const baseRate = rates.rates[baseCurrency];
				if (!baseRate) continue;
				currentRate = 1 / baseRate;
			} else {
				const baseRate = rates.rates[baseCurrency];
				const targetRate = rates.rates[targetCurrency];
				if (!baseRate || !targetRate) continue;
				currentRate = targetRate / baseRate;
			}

			if (!currentRate) continue;

			// Check if rate has changed by more than threshold
			const storedRate = existingPrice.exchangeRate;
			const rateChange = Math.abs(currentRate - storedRate) / storedRate;

			if (rateChange > EXCHANGE_RATE_THRESHOLD) {
				currenciesNeedingUpdate.push(targetCurrency);
			}
		}
	} catch (error) {
		notifyBugsnag(
			`Error checking prices need update for title ${titleId}`,
			toError(error),
		);
	}

	return currenciesNeedingUpdate;
}

/**
 * Initialize prices for all titles that don't have fixed prices yet
 */
export async function initializeAllTitlePrices(): Promise<void> {
	try {
		const titles = await db.selectFrom("titles").select("id").execute();

		for (const title of titles) {
			const existingPrices = await getAllFixedPrices(title.id);

			// If missing any prices, update all for this title
			if (existingPrices.size < SUPPORTED_CURRENCIES.length) {
				await updateTitlePrices(title.id);
			}
		}
	} catch (error) {
		notifyBugsnag("Error initializing all title prices", toError(error));
		throw error;
	}
}
