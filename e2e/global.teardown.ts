import { exec } from "node:child_process";
import { promisify } from "node:util";
import { test as teardown } from "@playwright/test";
import { log, logError } from "../postgres/utils";
import { toError } from "../src/lib/errors";

const execAsync = promisify(exec);

teardown("cleanup database", async () => {
	log("Running global teardown...");
	try {
		// First, stop the dev servers gracefully
		try {
			const { stdout: pid } = await execAsync("cat /tmp/e2e-dev-servers.pid");
			if (pid.trim()) {
				log(`Stopping dev servers (PID ${pid.trim()})...`);
				await execAsync(`kill ${pid.trim()}`);
				// Wait for graceful shutdown and connection cleanup
				await new Promise((resolve) => setTimeout(resolve, 5000));
				log("✓ Dev servers stopped");
			}
		} catch (error) {
			log("No dev servers PID file found, skipping dev server shutdown");
		}

		// Clean up PID file
		await execAsync("rm -f /tmp/e2e-dev-servers.pid").catch(() => {});

		// Now stop the Docker containers using the saved container IDs
		const containerIds: string[] = [];

		try {
			const { stdout: postgresCid } = await execAsync("cat /tmp/e2e-postgres.cid");
			if (postgresCid.trim()) containerIds.push(postgresCid.trim());
		} catch {}

		try {
			const { stdout: redisCid } = await execAsync("cat /tmp/e2e-redis.cid");
			if (redisCid.trim()) containerIds.push(redisCid.trim());
		} catch {}

		if (containerIds.length > 0) {
			log(`Stopping ${containerIds.length} container(s)...`);
			await execAsync(`docker stop ${containerIds.join(" ")}`);
			log("✓ Containers stopped");
		}

		// Clean up container ID files
		await execAsync("rm -f /tmp/e2e-postgres.cid /tmp/e2e-redis.cid").catch(() => {});

		log("✓ Global teardown complete");
	} catch (error) {
		logError("Error during teardown:", toError(error));
	}
});
