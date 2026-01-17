#!/usr/bin/env bun
/**
 * Starts the E2E test environment:
 * 1. Starts Docker containers (PostgreSQL and Redis)
 * 2. Waits for PostgreSQL to be ready and runs migrations
 * 3. Seeds the database with test data
 * 4. Starts the dev servers
 *
 * Usage: bun run e2e/start-e2e-env.ts
 */
import { exec } from "node:child_process";
import { promisify } from "node:util";
import { log, logError } from "../postgres/utils";
import { toError } from "../src/lib/errors";

const execAsync = promisify(exec);

const POSTGRES_URL = "postgresql://e2e_test:e2e_test@localhost:7340/aiteacher_e2e";
const REDIS_URL = "redis://localhost:7345";
const PORT = 7342;

async function startDockerContainers(): Promise<void> {
	log("Starting Docker containers...");

	// Check if containers are already running
	try {
		const { stdout: existingPostgres } = await execAsync(
			"docker ps --filter 'publish=7340' --format '{{.ID}}'",
		);
		if (existingPostgres.trim()) {
			log("PostgreSQL container already running");
		} else {
			await execAsync(
				'docker run --rm -d -p 7340:5432 -e POSTGRES_USER=e2e_test -e POSTGRES_PASSWORD=e2e_test -e POSTGRES_DB=aiteacher_e2e pgvector/pgvector:pg17 postgres -c max_connections=200 > /tmp/e2e-postgres.cid',
			);
			log("✓ PostgreSQL container started");
		}
	} catch {
		await execAsync(
			'docker run --rm -d -p 7340:5432 -e POSTGRES_USER=e2e_test -e POSTGRES_PASSWORD=e2e_test -e POSTGRES_DB=aiteacher_e2e pgvector/pgvector:pg17 postgres -c max_connections=200 > /tmp/e2e-postgres.cid',
		);
		log("✓ PostgreSQL container started");
	}

	try {
		const { stdout: existingRedis } = await execAsync(
			"docker ps --filter 'publish=7345' --format '{{.ID}}'",
		);
		if (existingRedis.trim()) {
			log("Redis container already running");
		} else {
			await execAsync(
				'docker run --rm -d -p 7345:6379 redis:8-alpine > /tmp/e2e-redis.cid',
			);
			log("✓ Redis container started");
		}
	} catch {
		await execAsync(
			'docker run --rm -d -p 7345:6379 redis:8-alpine > /tmp/e2e-redis.cid',
		);
		log("✓ Redis container started");
	}
}

async function waitForPostgresAndSetup(maxAttempts = 30): Promise<void> {
	for (let i = 0; i < maxAttempts; i++) {
		try {
			log(`Setting up database... (attempt ${i + 1}/${maxAttempts})`);
			const { stdout, stderr } = await execAsync(
				`POSTGRES_URL=${POSTGRES_URL} bun run e2e/setup-e2e-db.ts`,
			);
			if (stdout) log(stdout);
			if (stderr && !stderr.includes("warning")) logError(stderr);
			log("✓ Database setup complete");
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
	log("Seeding database...");
	try {
		const { stdout, stderr } = await execAsync(
			`POSTGRES_URL=${POSTGRES_URL} bun run e2e/seed-e2e-db.ts`,
		);
		if (stdout) log(stdout);
		if (stderr && !stderr.includes("warning")) logError(stderr);
		log("✓ Database seeded");
	} catch (error) {
		logError("Failed to seed database:", toError(error));
		throw error;
	}
}

async function startDevServers(): Promise<void> {
	log("Starting dev servers...");

	// Check if already running
	try {
		const { stdout } = await execAsync("lsof -i :7342 -t");
		if (stdout.trim()) {
			log("Dev servers already running on port 7342");
			return;
		}
	} catch {
		// Not running, continue to start
	}

	await execAsync(
		`sh -c "NODE_ENV=test PORT=${PORT} MOCK_OPENAI=true REDIS_URL=${REDIS_URL} POSTGRES_URL=${POSTGRES_URL} VITE_ENABLE_ANONYMOUS_LOGIN=true bun run dev-servers.ts > /tmp/e2e-dev-servers.log 2>&1 & echo \\$! > /tmp/e2e-dev-servers.pid"`,
	);
	const { stdout: pid } = await execAsync("cat /tmp/e2e-dev-servers.pid");
	log(`Dev servers started with PID ${pid.trim()}`);

	// Wait for server to be ready
	for (let i = 0; i < 60; i++) {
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
	throw new Error("Dev servers failed to start within 60 seconds");
}

async function main() {
	log("=== Starting E2E Environment ===");
	try {
		await startDockerContainers();
		await waitForPostgresAndSetup();
		await seedDatabase();
		await startDevServers();
		log("=== E2E Environment Ready ===");
		log(`  PostgreSQL: ${POSTGRES_URL}`);
		log(`  Redis: ${REDIS_URL}`);
		log(`  App: http://localhost:${PORT}`);
	} catch (error) {
		logError("Failed to start E2E environment:", toError(error));
		process.exit(1);
	}
}

main();
