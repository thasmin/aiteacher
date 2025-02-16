import { createFileRoute, redirect } from "@tanstack/react-router";
import { deleteCookie } from "@tanstack/start/server";

export const Route = createFileRoute("/logout")({
	loader: async (ctx) => {
		deleteCookie("aitSession");
		throw redirect({ href: "/" });
	},
});
