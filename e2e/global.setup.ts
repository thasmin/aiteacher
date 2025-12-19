import { exec } from "node:child_process";
import { promisify } from "node:util";
import { test as setup } from "@playwright/test";
import { log, logError } from "../postgres/utils";
import { toError } from "../src/lib/errors";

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
		logError("Failed to seed database:", toError(error));
		throw error;
	}
}

async function startDevServers(): Promise<void> {
	log("Starting dev servers...");
	// Start in background and save PID using nohup
	await execAsync(
		'sh -c "NODE_ENV=test PORT=7342 MOCK_OPENAI=true REDIS_URL=redis://localhost:7345 POSTGRES_URL=postgresql://e2e_test:e2e_test@localhost:7340/aiteacher_e2e VITE_ENABLE_ANONYMOUS_LOGIN=true bun run dev-servers.ts > /tmp/e2e-dev-servers.log 2>&1 & echo \\$! > /tmp/e2e-dev-servers.pid"',
	);
	const { stdout: pid } = await execAsync("cat /tmp/e2e-dev-servers.pid");
	log(`Dev servers started with PID ${pid.trim()}`);

	// Wait for server to be ready by checking if port is listening
	for (let i = 0; i < 30; i++) {
		try {
			const { stdout } = await execAsync("lsof -i :7342");
			if (stdout.includes("7342")) {
				log("✓ Dev servers ready");
				return;
			}
		} catch {
			// lsof returns error if no process found
		}
		await new Promise((resolve) => setTimeout(resolve, 1000));
	}
	throw new Error("Dev servers failed to start");
}

async function startDockerContainers(): Promise<void> {
	log("Starting Docker containers...");

	// Start PostgreSQL
	await execAsync(
		'sh -c "docker run --rm -d -p 7340:5432 -e POSTGRES_USER=e2e_test -e POSTGRES_PASSWORD=e2e_test -e POSTGRES_DB=aiteacher_e2e pgvector/pgvector:pg17 > /tmp/e2e-postgres.cid"',
	);

	// Start Redis
	await execAsync(
		'sh -c "docker run --rm -d -p 7345:6379 redis:8-alpine > /tmp/e2e-redis.cid"',
	);

	log("✓ Docker containers started");
}

setup("setup database", async () => {
	log("Running global setup...");
	await startDockerContainers();
	await waitForPostgres();
	await seedDatabase();
	await startDevServers();
	log("✓ Global setup complete");
});
