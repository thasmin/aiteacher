import fs from "node:fs";
import path from "node:path";
import { log, logError } from "./utils";

/**
 * Script to create a new empty SQL migration file with timestamp
 *
 * Usage:
 *   bun run create-migration <name>
 *
 * The name parameter is required and should describe the purpose of the migration.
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
		.replace(/[-T:\.Z]/g, "")
		.slice(0, 14);
	const filename = `${timestamp}_${name}.sql`;
	const filePath = path.join(__dirname, filename);
	const content = `-- Migration: ${name}
-- Created at: ${now.toISOString()}

-- Add your SQL statements here

`;

	// Write the file
	try {
		fs.writeFileSync(filePath, content);
		log(`✅ Created migration file: ${filename}`);
	} catch (error) {
		log(`❌ Error creating migration file: ${error}`);
		process.exit(1);
	}
}

main();
