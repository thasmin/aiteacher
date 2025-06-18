import { createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { deleteCookie } from "@tanstack/react-start/server";

const delCookie = createServerFn({ method: "GET" }).handler(() => {
	deleteCookie("aitSession");
});

export const Route = createFileRoute("/logout")({
	loader: async () => {
		delCookie();
		throw redirect({ href: "/" });
	},
});
