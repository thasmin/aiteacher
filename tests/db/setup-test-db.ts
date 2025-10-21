import { FileMigrationProvider, Migrator } from "kysely";
import { promises as fs } from "node:fs";
import * as path from "node:path";
import { testDb } from "./test-db";

let initializationPromise: Promise<void> | null = null;

export async function setupTestDatabase() {
	if (initializationPromise) return initializationPromise;
	initializationPromise = (async () => {
		const migrationsDir = path.join(process.cwd(), "postgres", "migrations");

		const migrator = new Migrator({
			db: testDb,
			provider: new FileMigrationProvider({
				fs,
				path,
				migrationFolder: migrationsDir,
			}),
		});

		const result = await migrator.migrateToLatest();

		if (result.error) {
			// biome-ignore lint/suspicious/noConsole: useful when running tests
			console.error("Migration failed:", result.error);
			throw result.error;
		}

		if (result.results && result.results.length > 0) {
			// biome-ignore lint/suspicious/noConsole: useful when running tests
			console.log(`✓ Executed ${result.results.length} migration(s)`);
		}
	})();
}
