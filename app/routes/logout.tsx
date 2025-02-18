import { createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/start";
import { deleteCookie } from "@tanstack/start/server";

const delCookie = createServerFn({ method: "GET" }).handler(() => {
	deleteCookie("aitSession");
});

export const Route = createFileRoute("/logout")({
	loader: async (ctx) => {
		delCookie();
		throw redirect({ href: "/" });
	},
});
