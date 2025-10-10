import { exec } from "node:child_process";
import { promisify } from "node:util";
import { log, logError } from "../postgres/utils";

const execAsync = promisify(exec);

async function waitForPostgres(maxAttempts = 30): Promise<void> {
	const postgresUrl =
		"postgresql://e2e_test:e2e_test@localhost:7340/aiteacher_e2e";

	for (let i = 0; i < maxAttempts; i++) {
		try {
			log(`Attempting to setup database... (attempt ${i + 1}/${maxAttempts})`);
			const { stdout, stderr } = await execAsync(
				`POSTGRES_URL=${postgresUrl} bun run e2e/setup-e2e-db.ts`,
			);
			if (stdout) log(stdout);
			if (stderr) logError(stderr);
			log("✓ Database setup complete");
			// Add a small delay to ensure connection pool is properly closed
			await new Promise((resolve) => setTimeout(resolve, 500));
			return;
		} catch (error) {
			if (i === maxAttempts - 1) {
				throw new Error(
					`Failed to setup database after ${maxAttempts} attempts: ${error}`,
				);
			}
			log(`Waiting for PostgreSQL... (attempt ${i + 1}/${maxAttempts})`);
			await new Promise((resolve) => setTimeout(resolve, 1000));
		}
	}
}

async function seedDatabase(): Promise<void> {
	const postgresUrl =
		"postgresql://e2e_test:e2e_test@localhost:7340/aiteacher_e2e";

	try {
		const { stdout, stderr } = await execAsync(
			`POSTGRES_URL=${postgresUrl} bun run e2e/seed-e2e-db.ts`,
		);
		if (stdout) log(stdout);
		if (stderr) logError(stderr);
	} catch (error) {
		logError("Failed to seed database:", error);
		throw error;
	}
}

export default async function globalSetup() {
	log("Running global setup...");
	await waitForPostgres();
	await seedDatabase();
	log("✓ Global setup complete");
}
