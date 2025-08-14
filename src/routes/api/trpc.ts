import Bugsnag from "@bugsnag/js";
import { createServerFileRoute } from "@tanstack/react-start/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { trpcRouter } from "../../trpc/router";

function handler({ request }: { request: Request }) {
	if (process.env.NODE_ENV === "production") {
		Bugsnag.start({
			apiKey: process.env.BUGSNAG_API_KEY || "",
			appVersion: process.env.APP_VERSION,
		});
	}
	return fetchRequestHandler({
		req: request,
		router: trpcRouter,
		endpoint: "api/trpc",
	});
}

export const ServerRoute = createServerFileRoute("/api/trpc").methods({
	GET: handler,
	POST: handler,
});
