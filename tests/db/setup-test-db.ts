import { sql } from "kysely";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { testDb } from "./test-db";

interface Migration {
	filename: string;
	sql: string;
}

async function loadMigrations(): Promise<Migration[]> {
	const migrationsDir = join(process.cwd(), "postgres");
	const files = await readdir(migrationsDir);
	const migrationFiles = files
		.filter((file) => file.endsWith(".sql") && file !== "01_schema.sql")
		.sort();

	const migrations: Migration[] = [];
	const schemaPath = join(migrationsDir, "01_schema.sql");
	const schemaSql = await readFile(schemaPath, "utf-8");
	migrations.push({
		filename: "01_schema.sql",
		sql: schemaSql,
	});
	for (const file of migrationFiles) {
		const filePath = join(migrationsDir, file);
		const sql = await readFile(filePath, "utf-8");
		migrations.push({ filename: file, sql });
	}
	return migrations;
}

async function createMigrationsTable() {
	await testDb.schema
		.createTable("migrations")
		.ifNotExists()
		.addColumn("id", "serial", (col) => col.primaryKey())
		.addColumn("filename", "varchar(255)", (col) => col.notNull().unique())
		.addColumn("executedAt", "timestamp", (col) =>
			col.defaultTo("now()").notNull(),
		)
		.execute();
}

async function executeMigration(migration: Migration) {
	try {
		await sql`BEGIN`.execute(testDb);
		await sql`${sql.raw(migration.sql)}`.execute(testDb);
		await sql`INSERT INTO migrations (filename) VALUES (${migration.filename})`.execute(
			testDb,
		);
		await sql`COMMIT`.execute(testDb);
	} catch (error) {
		// biome-ignore lint/suspicious/noConsole: useful when running tests
		console.error(`Error executing migration ${migration.filename}:`, error);
		await sql`ROLLBACK`.execute(testDb);
		throw error;
	}
}

let initializationPromise: Promise<void> | null = null;

export async function setupTestDatabase() {
	if (initializationPromise) return initializationPromise;
	initializationPromise = (async () => {
		await createMigrationsTable();
		const existingMigrations = await testDb
			.selectFrom("migrations")
			.select("filename")
			.execute();
		const migrations = await loadMigrations();
		const executedFilenames = new Set(
			existingMigrations.map((m) => m.filename),
		);
		for (const migration of migrations) {
			if (!executedFilenames.has(migration.filename)) {
				await executeMigration(migration);
			}
		}
	})();
}
