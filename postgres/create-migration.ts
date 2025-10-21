import fs from "node:fs";
import path from "node:path";
import { log, logError } from "./utils";

/**
 * Script to create a new TypeScript migration file for Kysely
 *
 * Usage:
 *   bun run create-migration <name>
 *
 * The name parameter is required and should describe the purpose of the migration.
 * Creates a new TypeScript file with up() and down() function stubs.
 */

function main() {
	const args = process.argv.slice(2);
	const name = args[0];

	if (!name) {
		logError("❌ Error: Migration name is required");
		logError("Usage: bun run create-migration <name>");
		process.exit(1);
	}

	const now = new Date();
	const timestamp = now
		.toISOString()
		.replace(/[-T:.Z]/g, "")
		.slice(0, 14);

	// Convert snake_case name to kebab-case for better readability in filenames
	const kebabName = name.toLowerCase().replace(/_/g, "_");
	const filename = `${timestamp}_${kebabName}.ts`;
	const migrationFolder = path.join(__dirname, "migrations");
	const filePath = path.join(migrationFolder, filename);

	// Ensure migrations directory exists
	if (!fs.existsSync(migrationFolder)) {
		fs.mkdirSync(migrationFolder, { recursive: true });
	}

	const content = `import { Kysely, sql } from 'kysely'

export async function up(db: Kysely<any>): Promise<void> {
  // Write the migration code to upgrade the schema
  // Example: await sql\`ALTER TABLE users ADD COLUMN new_column text\`.execute(db)
}

export async function down(db: Kysely<any>): Promise<void> {
  // Write the migration code to downgrade the schema
  // Example: await sql\`ALTER TABLE users DROP COLUMN new_column\`.execute(db)
}
`;

	try {
		fs.writeFileSync(filePath, content);
		log(`✅ Created migration file: ${filename}`);
		log(`📝 Location: ${filePath}`);
		log("🚀 Next step: Edit the file and add your migration logic");
	} catch (error) {
		logError(`❌ Error creating migration file: ${error}`);
		process.exit(1);
	}
}

main();
