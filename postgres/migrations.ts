import { sql } from "kysely";
import fs from "node:fs";
import path from "node:path";
import db from "../src/lib/db/db";
import { toError } from "../src/lib/errors";
import { log, logError } from "./utils";

/**
 * Database migration functions
 *
 * This module provides:
 * 1. Creates a migrations table if it doesn't exist
 * 2. Reads all SQL files in the postgres directory
 * 3. Checks which files have already been run
 * 4. Runs any SQL files that haven't been run yet
 * 5. Records the execution in the migrations table
 */

export async function runMigrations() {
	log("Starting database migrations...");
	await createMigrationsTable();
	const sqlFiles = await getSqlFiles();
	const executedMigrations = await getExecutedMigrations();
	const executedFilenames = new Set(executedMigrations.map((m) => m.filename));
	const pendingFiles = sqlFiles.filter(
		(file) => !executedFilenames.has(path.basename(file)),
	);
	if (pendingFiles.length === 0) {
		log("No pending migrations found.");
		return;
	}
	log(`Found ${pendingFiles.length} pending migrations.`);
	for (const file of pendingFiles) {
		await runMigration(file);
	}
	log("All migrations completed successfully.");
}

async function createMigrationsTable() {
	try {
		await sql`
		    CREATE TABLE IF NOT EXISTS migrations (
		      id SERIAL PRIMARY KEY,
		      filename TEXT NOT NULL UNIQUE,
		      executed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
		    )`.execute(db);
		log("Migrations table ready.");
	} catch (error) {
		logError("Error creating migrations table", toError(error));
		throw error;
	}
}

async function getSqlFiles(): Promise<string[]> {
	const directoryPath = path.dirname(import.meta.path);

	try {
		const files = await fs.promises.readdir(directoryPath);
		return files
			.filter((file) => file.endsWith(".sql"))
			.map((file) => path.join(directoryPath, file))
			.sort();
	} catch (error) {
		logError("Error reading SQL files", toError(error));
		throw error;
	}
}

async function getExecutedMigrations() {
	try {
		return await db.selectFrom("migrations").select(["filename"]).execute();
	} catch (error) {
		logError("Error fetching executed migrations", toError(error));
		throw error;
	}
}

async function runMigration(filePath: string) {
	const filename = path.basename(filePath);
	log(`Running migration: ${filename}`);
	try {
		const content = await fs.promises.readFile(filePath, "utf8");
		await db.transaction().execute(async (trx) => {
			await sql`${sql.raw(content)}`.execute(trx);
			await trx.insertInto("migrations").values({ filename }).execute();
		});
		log(`Migration ${filename} completed successfully.`);
	} catch (error) {
		logError(`Error running migration ${filename}`, toError(error));
		throw error;
	}
}
