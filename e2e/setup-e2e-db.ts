/** biome-ignore-all lint/suspicious/noConsole: this runs in console */
import { sql } from "kysely";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { e2eDb as db } from "./db";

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
		const sqlContent = await readFile(filePath, "utf-8");
		migrations.push({ filename: file, sql: sqlContent });
	}
	return migrations;
}

async function createMigrationsTable() {
	await db.schema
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
		await sql`BEGIN`.execute(db);
		await sql`${sql.raw(migration.sql)}`.execute(db);
		await sql`INSERT INTO migrations (filename) VALUES (${migration.filename})`.execute(
			db,
		);
		await sql`COMMIT`.execute(db);
		console.log(`✓ Executed migration: ${migration.filename}`);
	} catch (error) {
		console.error(`✗ Error executing migration ${migration.filename}:`, error);
		await sql`ROLLBACK`.execute(db);
		throw error;
	}
}

async function setupE2EDatabase() {
	console.log("Setting up E2E database...");
	await createMigrationsTable();
	const existingMigrations = await db
		.selectFrom("migrations")
		.select("filename")
		.execute();
	const migrations = await loadMigrations();
	const executedFilenames = new Set(existingMigrations.map((m) => m.filename));

	let executed = 0;
	for (const migration of migrations) {
		if (!executedFilenames.has(migration.filename)) {
			await executeMigration(migration);
			executed++;
		}
	}

	if (executed === 0) {
		console.log("✓ Database already up to date");
	} else {
		console.log(`✓ Executed ${executed} migration(s)`);
	}

	await db.destroy();
}

setupE2EDatabase().catch((error) => {
	console.error("Failed to setup E2E database:", error);
	process.exit(1);
});
