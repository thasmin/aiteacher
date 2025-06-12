import fs from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "@tanstack/react-start/config";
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
	server: { preset: "bun" },
	vite: {
		plugins: [
			//@ts-ignore
			tsConfigPaths({ projects: ["./tsconfig.json"] }),
			//@ts-ignore
			tailwindcss(),
			//@ts-ignore
			...getBugsnagPlugins(),
		],
		server: {
			cors: {
				credentials: true,
			},
		},
	},
});
