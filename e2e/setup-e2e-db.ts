import { FileMigrationProvider, Migrator } from "kysely";
import { promises as fs } from "node:fs";
import * as path from "node:path";
import { log, logError } from "../postgres/utils";
import db from "../src/lib/db/db";

async function setupE2EDatabase() {
	log("Setting up E2E database...");

	const migrationsDir = path.join(process.cwd(), "postgres", "migrations");

	const migrator = new Migrator({
		db,
		provider: new FileMigrationProvider({
			fs,
			path,
			migrationFolder: migrationsDir,
		}),
	});

	const result = await migrator.migrateToLatest();
	log("result");
	log(JSON.stringify(result, null, 2));

	if (result.error) {
		logError("Migration failed:", result.error as unknown as Error);
		throw result.error;
	}

	if (result.results && result.results.length > 0) {
		log(`✓ Executed ${result.results.length} migration(s)`);
	} else {
		log("✓ Database already up to date");
	}

	await db.destroy();
}

log("running setup-e2e-db.ts");
setupE2EDatabase().catch((error) => {
	logError("Failed to setup E2E database:", error);
	process.exit(1);
});
