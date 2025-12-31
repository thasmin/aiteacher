import BugsnagPerformance from "@bugsnag/browser-performance";
import Bugsnag from "@bugsnag/js";
import BugsnagPluginReact from "@bugsnag/plugin-react";
import { QueryClient } from "@tanstack/react-query";
import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { routerWithQueryClient } from "@tanstack/react-router-with-query";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import {
	createTRPCClient,
	httpBatchStreamLink,
	httpSubscriptionLink,
	splitLink,
} from "@trpc/client";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import LogRocket from "logrocket";
import React from "react";
import superjson from "superjson";
import { routeTree } from "./routeTree.gen";
import { TRPCProvider } from "./trpc/react";
import type { TRPCRouter } from "./trpc/router";

if (import.meta.env.PROD && typeof window !== "undefined")
	LogRocket.init("1fghhz/matter");

let initted = false;
if (import.meta.env.PROD && !initted) {
	Bugsnag.start({
		apiKey: "d9f888a016f899759a20f192893d1712",
		appVersion: "1.0.3",
		plugins: [new BugsnagPluginReact()],
	});
	BugsnagPerformance.start({
		apiKey: "d9f888a016f899759a20f192893d1712",
	});
	initted = true;
}

const ErrorBoundary = import.meta.env.PROD
	? (Bugsnag.getPlugin("react")?.createErrorBoundary(React) ?? React.Fragment)
	: React.Fragment;

export function getRouter() {
	// Call getUrl and getIncomingHeaders inside the function to avoid initialization errors
	const getUrl = createIsomorphicFn()
		.client(() => "/api/trpc")
		.server(() => `http://localhost:${process.env.PORT}/api/trpc`);
	const url = getUrl();
	const getIncomingHeaders = createIsomorphicFn()
		.client(() => ({}))
		.server(() => getRequestHeaders());
	const headers = getIncomingHeaders();

	const trpcRouter = createTRPCClient<TRPCRouter>({
		links: [
			splitLink({
				condition: (op) => op.type === "subscription",
				true: httpSubscriptionLink({
					transformer: superjson,
					url,
				}),
				false: httpBatchStreamLink({
					transformer: superjson,
					url,
					headers,
				}),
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
		router: ReturnType<typeof getRouter>;
	}
}
