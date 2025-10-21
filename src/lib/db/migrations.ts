import { FileMigrationProvider, Migrator } from "kysely";
import { promises as fs } from "node:fs";
import * as path from "node:path";
import { log, logError } from "../../../postgres/utils";
import db from "./db";

let migrationsRun = false;

/**
 * Initialize and run migrations automatically on server startup
 * Uses Kysely's Migrator with FileMigrationProvider to manage schema updates
 */
async function initializeMigrations(): Promise<void> {
	// Prevent multiple migration runs if this function is called multiple times
	if (migrationsRun) {
		log("[Migrations] Already initialized, skipping");
		return;
	}

	try {
		log("[Migrations] Starting database migrations...");

		// Get migrations directory using import.meta.url for better compatibility
		// Current file is at src/lib/db/migrations.ts, migrations are at postgres/migrations/
		const migrationFolder = new URL(
			"../../../postgres/migrations",
			import.meta.url,
		).pathname;

		const migrator = new Migrator({
			db,
			provider: new FileMigrationProvider({
				fs,
				path,
				migrationFolder,
			}),
		});

		const result = await migrator.migrateToLatest();

		if (result.error) {
			logError("[Migrations] Migration failed:", result.error as Error);
			throw result.error;
		}

		if (result.results && result.results.length > 0) {
			log(`[Migrations] Executed ${result.results.length} migration(s):`);
			for (const res of result.results) {
				if (res.status === "Success") {
					log(`  ✓ ${res.migrationName}`);
				} else {
					logError(
						`  ✗ ${res.migrationName}`,
						(res as unknown as { error: Error }).error,
					);
				}
			}
		} else {
			log("[Migrations] No pending migrations found");
		}

		log("[Migrations] All migrations completed successfully");
		migrationsRun = true;
	} catch (error) {
		logError("[Migrations] Error running migrations:", error);
		throw error;
	}
}

export { initializeMigrations };
