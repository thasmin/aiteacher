import { runMigrations } from "./migrations";

/**
 * CLI script to run PostgreSQL migrations
 */

async function main() {
	await runMigrations();
}

main()
	.then(() => process.exit(0))
	.catch(() => process.exit(1));
