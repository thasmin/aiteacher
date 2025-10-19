import tailwindcss from "@tailwindcss/vite";
import { nitroV2Plugin } from "@tanstack/nitro-v2-vite-plugin";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import fs from "node:fs";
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
	build: {
		sourcemap: true,
		manifest: true,
		rollupOptions: { external: ["bun"] },
	},
	ssr: { external: ["bun"] },
	plugins: [
		tsConfigPaths({ projects: ["./tsconfig.json"] }),
		tanstackStart(),
		nitroV2Plugin({ preset: "bun", compatibilityDate: "2025-10-07" }),
		viteReact(),
		tailwindcss(),
		...getBugsnagPlugins(),
	],
});
