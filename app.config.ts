import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "@tanstack/react-start/config";
import {
	BugsnagBuildReporterPlugin,
	BugsnagSourceMapUploaderPlugin,
} from "vite-plugin-bugsnag";
import tsConfigPaths from "vite-tsconfig-paths";

const bugsnagOptions = {
	apiKey: process.env.BUGSNAG_API_KEY,
	appVersion: process.env.APP_VERSION,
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
			BugsnagBuildReporterPlugin({
				...bugsnagOptions,
				releaseStage: process.env.NODE_ENV,
			}),
			//@ts-ignore
			BugsnagSourceMapUploaderPlugin({
				...bugsnagOptions,
				overwrite: true,
			}),
		],
		server: {
			cors: {
				credentials: true,
			},
		},
	},
});
