import { log, logError, notifyBugsnag } from "../../postgres/utils";
import db from "../lib/db/db";
import { toError } from "../lib/errors";
import {
	checkPricesNeedUpdate,
	initializeAllTitlePrices,
	updateTitlePrices,
} from "../lib/pricing";

// Lock to prevent overlapping executions
let isPriceUpdateRunning = false;

// Store interval ID to prevent memory leaks on multiple calls
let priceUpdateIntervalId: ReturnType<typeof setInterval> | null = null;

/**
 * Check and update prices for all titles where exchange rates have changed significantly
 * @returns Object with counts of titles checked, updated, and any failures
 */
export async function processAllTitlePriceUpdates(): Promise<{
	checked: number;
	updated: number;
	failed: number;
}> {
	let checked = 0;
	let updated = 0;
	let failed = 0;

	try {
		// Get all titles
		const titles = await db
			.selectFrom("titles")
			.select(["id", "name"])
			.execute();

		if (titles.length === 0) {
			log("No titles found for price update check");
			return { checked: 0, updated: 0, failed: 0 };
		}

		log(`Checking prices for ${titles.length} titles`);

		for (const title of titles) {
			checked++;

			try {
				// Check if any prices need updating
				const currenciesNeedingUpdate = await checkPricesNeedUpdate(title.id);

				if (currenciesNeedingUpdate.length > 0) {
					log(
						`Title "${title.name}" (${title.id}) needs price update for currencies: ${currenciesNeedingUpdate.join(", ")}`,
					);

					await updateTitlePrices(title.id);
					updated++;

					log(`Updated prices for title "${title.name}" (${title.id})`);
				}
			} catch (error) {
				failed++;
				logError(
					`Failed to update prices for title ${title.id}:`,
					toError(error),
				);
				// Continue with next title
			}
		}

		log(
			`Completed price update check: ${checked} titles checked, ${updated} updated, ${failed} failed`,
		);
		return { checked, updated, failed };
	} catch (error) {
		logError("Error in processAllTitlePriceUpdates:", toError(error));
		return { checked, updated, failed };
	}
}

/**
 * Initialize prices for any titles that don't have them yet
 */
export async function ensureAllTitlePricesInitialized(): Promise<void> {
	try {
		log("Ensuring all title prices are initialized");
		await initializeAllTitlePrices();
		log("All title prices initialized");
	} catch (error) {
		notifyBugsnag("Error initializing title prices", toError(error));
	}
}

/**
 * Start the scheduled price update loop
 * Runs every 6 hours, with protection against overlapping executions
 */
export async function startPriceUpdateScheduler(): Promise<void> {
	const INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours

	// Clear any existing interval to prevent memory leaks
	if (priceUpdateIntervalId) {
		clearInterval(priceUpdateIntervalId);
		priceUpdateIntervalId = null;
	}

	log("Starting price update scheduler (every 6 hours)");

	// Run immediately on startup to ensure prices are initialized
	await ensureAllTitlePricesInitialized();
	await processAllTitlePriceUpdates();

	// Then run periodically with lock protection
	priceUpdateIntervalId = setInterval(() => {
		if (isPriceUpdateRunning) {
			log(
				"Skipping scheduled price update - previous run still in progress",
			);
			return;
		}

		isPriceUpdateRunning = true;
		processAllTitlePriceUpdates()
			.catch((error) => {
				logError(
					"Error in scheduled processAllTitlePriceUpdates:",
					toError(error),
				);
			})
			.finally(() => {
				isPriceUpdateRunning = false;
			});
	}, INTERVAL_MS);
}
