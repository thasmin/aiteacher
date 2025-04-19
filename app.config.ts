import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "@tanstack/react-start/config";
import tsConfigPaths from "vite-tsconfig-paths";

//@ts-ignore
export default defineConfig({
	server: { preset: "bun" },
	vite: {
		//@ts-ignore
		plugins: [tsConfigPaths({ projects: ["./tsconfig.json"] }), tailwindcss()],
	},
});
