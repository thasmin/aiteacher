import { exec } from "node:child_process";
import { promisify } from "node:util";

const execAsync = promisify(exec);

export default async function globalTeardown() {
	// Only clean up in CI - locally we want to reuse the servers
	if (process.env.CI) {
		console.log("Running global teardown...");
		try {
			// Stop any running containers on our test ports
			await execAsync(
				"docker ps -q --filter publish=7340 --filter publish=7345 | xargs -r docker stop",
			).catch(() => {
				/* ignore errors */
			});
			console.log("✓ Global teardown complete");
		} catch (error) {
			console.error("Error during teardown:", error);
		}
	}
}
