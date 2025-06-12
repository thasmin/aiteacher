import BugsnagPerformance from "@bugsnag/browser-performance";
import Bugsnag from "@bugsnag/js";
import BugsnagPluginReact from "@bugsnag/plugin-react";
import { QueryClient } from "@tanstack/react-query";
import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { routerWithQueryClient } from "@tanstack/react-router-with-query";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getHeaders } from "@tanstack/react-start/server";
import { createTRPCClient, httpBatchStreamLink } from "@trpc/client";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import React from "react";
import superjson from "superjson";
import { routeTree } from "./routeTree.gen";
import { TRPCProvider } from "./trpc/react";
import type { TRPCRouter } from "./trpc/router";

Bugsnag.start({
	apiKey: process.env.BUGSNAG_API_KEY ?? import.meta.env.VITE_BUGSNAG_API_KEY,
	appVersion: process.env.APP_VERSION ?? import.meta.env.VITE_APP_VERSION,
	plugins: [new BugsnagPluginReact()],
});
BugsnagPerformance.start({
	apiKey: process.env.BUGSNAG_API_KEY ?? import.meta.env.VITE_BUGSNAG_API_KEY,
});

const ErrorBoundary =
	Bugsnag.getPlugin("react")?.createErrorBoundary(React) ?? React.Fragment;

const getIncomingHeaders = createIsomorphicFn()
	.client(() => ({}))
	.server(() => getHeaders());
const getUrl = createIsomorphicFn()
	.client(() => "/api/trpc")
	.server(() => `http://localhost:${process.env.PORT}/api/trpc`);

export function createRouter() {
	const trpcRouter = createTRPCClient<TRPCRouter>({
		links: [
			httpBatchStreamLink({
				transformer: superjson,
				url: getUrl(),
				headers: getIncomingHeaders(),
			}),
		],
	});

	const queryClient = new QueryClient({
		defaultOptions: {
			queries: {
				staleTime: 1000 * 60,
			},
		},
	});

	const serverHelpers = createTRPCOptionsProxy({
		client: trpcRouter,
		queryClient: queryClient,
	});

	return routerWithQueryClient(
		createTanStackRouter({
			routeTree,
			scrollRestoration: true,
			context: { queryClient, trpc: serverHelpers },
		}),
		queryClient,
		{
			WrapProvider: ({ children }) => (
				<ErrorBoundary>
					<TRPCProvider queryClient={queryClient} trpcClient={trpcRouter}>
						{children}
					</TRPCProvider>
				</ErrorBoundary>
			),
		},
	);
}

declare module "@tanstack/react-router" {
	interface Register {
		router: ReturnType<typeof createRouter>;
	}
}
