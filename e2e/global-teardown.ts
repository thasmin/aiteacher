import { exec } from "node:child_process";
import { promisify } from "node:util";
import { log, logError } from "../postgres/utils";

const execAsync = promisify(exec);

export default async function globalTeardown() {
	log("Running global teardown...");
	try {
		// Stop any running containers on our test ports
		// This finds containers publishing on ports 7340 or 7345 and stops them
		const { stdout: postgresContainers } = await execAsync(
			"docker ps -q --filter publish=7340",
		).catch(() => ({ stdout: "" }));

		const { stdout: redisContainers } = await execAsync(
			"docker ps -q --filter publish=7345",
		).catch(() => ({ stdout: "" }));

		const containerIds = [
			...postgresContainers.trim().split("\n").filter(Boolean),
			...redisContainers.trim().split("\n").filter(Boolean),
		];

		if (containerIds.length > 0) {
			log(`Stopping ${containerIds.length} container(s)...`);
			await execAsync(`docker stop ${containerIds.join(" ")}`);
			log("✓ Containers stopped");
		}

		log("✓ Global teardown complete");
	} catch (error) {
		logError("Error during teardown:", error);
	}
}
