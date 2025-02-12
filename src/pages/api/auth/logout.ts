import type { APIRoute } from "astro";

export const GET: APIRoute = (context) => {
	context.cookies.delete("aitSession");
	return context.redirect("/");
};
