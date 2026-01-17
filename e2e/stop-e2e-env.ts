#!/usr/bin/env bun
/**
 * Stops the E2E test environment:
 * 1. Stops the dev servers
 * 2. Stops Docker containers (PostgreSQL and Redis)
 *
 * Usage: bun run e2e/stop-e2e-env.ts
 */
import { exec } from "node:child_process";
import { promisify } from "node:util";
import { log, logError } from "../postgres/utils";
import { toError } from "../src/lib/errors";

const execAsync = promisify(exec);

async function stopDevServers(): Promise<void> {
	log("Stopping dev servers...");

	// Try to kill by PID file first
	try {
		const { stdout: pid } = await execAsync("cat /tmp/e2e-dev-servers.pid");
		if (pid.trim()) {
			log(`Stopping dev servers (PID ${pid.trim()})...`);
			await execAsync(`kill ${pid.trim()}`).catch(() => {});
			await new Promise((resolve) => setTimeout(resolve, 2000));
			log("✓ Dev servers stopped");
		}
	} catch {
		// PID file not found
	}

	// Also try to kill any process on port 7342
	try {
		const { stdout: pids } = await execAsync("lsof -i :7342 -t");
		if (pids.trim()) {
			for (const pid of pids.trim().split("\n")) {
				await execAsync(`kill ${pid}`).catch(() => {});
			}
			log("✓ Killed processes on port 7342");
		}
	} catch {
		// No process on port
	}

	// Clean up PID file
	await execAsync("rm -f /tmp/e2e-dev-servers.pid").catch(() => {});
}

async function stopDockerContainers(): Promise<void> {
	log("Stopping Docker containers...");

	const containerIds: string[] = [];

	// Get container IDs from files
	try {
		const { stdout: postgresCid } = await execAsync("cat /tmp/e2e-postgres.cid");
		if (postgresCid.trim()) containerIds.push(postgresCid.trim());
	} catch {}

	try {
		const { stdout: redisCid } = await execAsync("cat /tmp/e2e-redis.cid");
		if (redisCid.trim()) containerIds.push(redisCid.trim());
	} catch {}

	// Also find containers by port
	try {
		const { stdout: postgresContainer } = await execAsync(
			"docker ps --filter 'publish=7340' --format '{{.ID}}'",
		);
		if (postgresContainer.trim() && !containerIds.includes(postgresContainer.trim())) {
			containerIds.push(postgresContainer.trim());
		}
	} catch {}

	try {
		const { stdout: redisContainer } = await execAsync(
			"docker ps --filter 'publish=7345' --format '{{.ID}}'",
		);
		if (redisContainer.trim() && !containerIds.includes(redisContainer.trim())) {
			containerIds.push(redisContainer.trim());
		}
	} catch {}

	if (containerIds.length > 0) {
		log(`Stopping ${containerIds.length} container(s)...`);
		await execAsync(`docker stop ${containerIds.join(" ")}`).catch(() => {});
		log("✓ Containers stopped");
	} else {
		log("No containers to stop");
	}

	// Clean up container ID files
	await execAsync("rm -f /tmp/e2e-postgres.cid /tmp/e2e-redis.cid").catch(() => {});
}

async function main() {
	log("=== Stopping E2E Environment ===");
	try {
		await stopDevServers();
		await stopDockerContainers();
		log("=== E2E Environment Stopped ===");
	} catch (error) {
		logError("Error during shutdown:", toError(error));
		process.exit(1);
	}
}

main();
