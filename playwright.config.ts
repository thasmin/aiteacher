import { defineConfig, devices } from "@playwright/test";

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
	testDir: "./e2e",
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 2 : 0,
	reporter: "list",
	workers: 1, // Run tests serially to avoid database conflicts
	fullyParallel: false,
	use: {
		baseURL: "http://localhost:7342",
		trace: "on-first-retry",
	},

	projects: [
		{
			name: "setup db",
			testMatch: /global\.setup\.ts/,
			teardown: "cleanup db",
		},
		{
			name: "cleanup db",
			testMatch: /global\.teardown\.ts/,
		},
		{
			name: "chromium",
			testIgnore: /global\.(setup|teardown)\.ts/,
			use: { ...devices["Desktop Chrome"] },
			dependencies: ["setup db"],
		},

		{
			name: "firefox",
			testIgnore: /global\.(setup|teardown)\.ts/,
			use: { ...devices["Desktop Firefox"] },
			dependencies: ["setup db"],
		},

		{
			name: "webkit",
			testIgnore: /global\.(setup|teardown)\.ts/,
			use: { ...devices["Desktop Safari"] },
			dependencies: ["setup db"],
		},
	],

});
