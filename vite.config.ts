import fs from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import {
	BugsnagBuildReporterPlugin,
	BugsnagSourceMapUploaderPlugin,
} from "vite-plugin-bugsnag";
import tsConfigPaths from "vite-tsconfig-paths";

const getBugsnagPlugins = () => {
	const packageJson = JSON.parse(fs.readFileSync("./package.json", "utf-8"));
	const appVersion = process.env.APP_VERSION ?? packageJson.version;
	const apiKey = process.env.BUGSNAG_API_KEY;
	if (!apiKey || !appVersion) return [];
	return [
		BugsnagBuildReporterPlugin({
			apiKey,
			appVersion,
			releaseStage: process.env.NODE_ENV,
		}),
		BugsnagSourceMapUploaderPlugin({
			apiKey,
			appVersion,
			overwrite: true,
		}),
	];
};

export default defineConfig({
	plugins: [
		tsConfigPaths({ projects: ["./tsconfig.json"] }),
		tanstackStart({
			target: "bun",
			customViteReactPlugin: true,
			pages: [
				{
					path: "/launch",
					prerender: { enabled: true },
				},
			],
		}),
		viteReact(),
		tailwindcss(),
		...getBugsnagPlugins(),
	],
});
