import { defineConfig, devices } from "@playwright/test";

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
	testDir: "./e2e",
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 2 : 0,
	reporter: "list",
	globalSetup: "./e2e/global-setup.ts",
	globalTeardown: "./e2e/global-teardown.ts",
	workers: 1, // Run tests serially to avoid database conflicts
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

	webServer: [
		{
			command:
				"docker run --rm -p 7340:5432 -e POSTGRES_USER=e2e_test -e POSTGRES_PASSWORD=e2e_test -e POSTGRES_DB=aiteacher_e2e pgvector/pgvector:pg17",
			port: 7340,
			reuseExistingServer: !process.env.CI,
			timeout: 60000,
		},
		{
			command: "docker run --rm -p 7345:6379 redis:8-alpine",
			port: 7345,
			reuseExistingServer: !process.env.CI,
			timeout: 30000,
		},
		{
			command:
				"NODE_ENV=test PORT=7342 E2E_TEST=true REDIS_URL=redis://localhost:7345 POSTGRES_URL=postgresql://e2e_test:e2e_test@localhost:7340/aiteacher_e2e bun run dev-servers.ts",
			url: "http://localhost:7342",
			reuseExistingServer: !process.env.CI,
		},
	],
});
