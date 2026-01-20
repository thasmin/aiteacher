import BugsnagPerformance from "@bugsnag/browser-performance";
import Bugsnag from "@bugsnag/js";
import BugsnagPluginReact from "@bugsnag/plugin-react";
import { QueryClient } from "@tanstack/react-query";
import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { routeTree } from "./routeTree.gen";
import { trpcClient } from "./trpc/react";

let initted = false;
if (import.meta.env.PROD && typeof window !== "undefined" && !initted) {
	Bugsnag.start({
		apiKey: "d9f888a016f899759a20f192893d1712",
		appVersion: "1.1.0",
		plugins: [new BugsnagPluginReact()],
	});
	BugsnagPerformance.start({
		apiKey: "d9f888a016f899759a20f192893d1712",
	});
	initted = true;
}

export function getRouter() {
	const queryClient = new QueryClient({
		defaultOptions: { queries: { staleTime: 1000 * 60 } },
	});

	const serverHelpers = createTRPCOptionsProxy({
		client: trpcClient,
		queryClient,
	});

	return createTanStackRouter({
		routeTree,
		context: { queryClient, trpc: serverHelpers },
	});
}
