import tsConfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

export default defineConfig({
	plugins: [tsConfigPaths({ projects: ["./tsconfig.json"] })],
	test: {
		globals: true,
		setupFiles: ["./tests/setup.ts"],
		include: ["**/*.test.{ts,tsx}"],
		exclude: [
			"**/node_modules/**",
			"**/.{git,output,nitro,vscode}/**",
			"**/{vite,vitest}.config.*",
		],
		coverage: {
			provider: "v8",
			excludeAfterRemap: true,
			reporter: ["text", "json", "html"],
			exclude: [
				"node_modules/**",
				"coverage/**",
				"**/*.d.ts",
				"test{,s}/**",
				"test{,-*}.{js,cjs,mjs,ts,tsx,jsx}",
				"**/*{.,-}test.{js,cjs,mjs,ts,tsx,jsx}",
				"{vite,vitest}.config.*",
				"postgres/**",
				"src/routeTree.gen.ts",
				"{.output,dist}/**",
			],
		},
	},
});
//
