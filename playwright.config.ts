import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright configuration for E2E tests.
 *
 * The E2E environment (Docker containers, dev servers) should be started
 * before running tests using: bun run e2e:env:start
 *
 * Or use: bun run e2e (which handles start/stop automatically)
 */
export default defineConfig({
	testDir: "./e2e",
	testIgnore: [
		"**/setup-e2e-db.ts",
		"**/seed-e2e-db.ts",
		"**/start-e2e-env.ts",
		"**/stop-e2e-env.ts",
		"**/helpers.ts",
		"**/test-constants.ts",
		"**/db.ts",
	],
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 2 : 0,
	reporter: "list",
	workers: 1,
	fullyParallel: false,
	use: {
		baseURL: "http://localhost:7342",
		trace: "on-first-retry",
	},

	projects: [
		{
			name: "chromium",
			use: { ...devices["Desktop Chrome"] },
		},
		{
			name: "firefox",
			use: { ...devices["Desktop Firefox"] },
		},
		{
			name: "webkit",
			use: { ...devices["Desktop Safari"] },
		},
	],
});
