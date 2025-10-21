import { FileMigrationProvider, Migrator } from "kysely";
import { promises as fs } from "node:fs";
import * as path from "node:path";
import db from "../src/lib/db/db";
import { log, logError } from "./utils";

/**
 * Script to run PostgreSQL migrations using Kysely's migration system
 *
 * This script:
 * 1. Creates a migrator instance with TypeScript migration files
 * 2. Discovers all migration files in the migrations directory
 * 3. Runs any pending migrations in order
 * 4. Manages migration state automatically in the kysely_migrations table
 */

async function main() {
	log("Starting database migrations...");

	const migrationFolder = path.join(__dirname, "migrations");

	try {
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
			logError("Migration failed", result.error as unknown as Error);
			throw result.error;
		}

		if (result.results && result.results.length > 0) {
			log(`Executed ${result.results.length} migration(s):`);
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
			log("No pending migrations found.");
		}

		log("All migrations completed successfully.");
	} catch (error) {
		logError("Error running migrations", error);
		throw error;
	}
}

main()
	.then(() => process.exit(0))
	.catch(() => process.exit(1));
