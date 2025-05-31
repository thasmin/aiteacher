import { QueryClient } from "@tanstack/react-query";
import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { routerWithQueryClient } from "@tanstack/react-router-with-query";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getHeaders } from "@tanstack/react-start/server";
import { createTRPCClient, httpBatchStreamLink } from "@trpc/client";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import superjson from "superjson";
import { routeTree } from "./routeTree.gen";
import { TRPCProvider } from "./trpc/react";
import type { TRPCRouter } from "./trpc/router";

const getIncomingHeaders = createIsomorphicFn()
	.client(() => ({}))
	.server(() => {
		try {
			return getHeaders();
		} catch (e) {
			return {};
		}
	});
const getUrl = createIsomorphicFn()
	.client(() => "/api/trpc")
	.server(() => `http://localhost:${process.env.PORT}/api/trpc`);

export const trpcRouter = createTRPCClient<TRPCRouter>({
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
			staleTime: 1000 * 60 * 60,
		},
	},
});

const serverHelpers = createTRPCOptionsProxy({
	client: trpcRouter,
	queryClient: queryClient,
});

export function createRouter() {
	return routerWithQueryClient(
		createTanStackRouter({
			routeTree,
			scrollRestoration: true,
			context: { queryClient, trpc: serverHelpers },
		}),
		queryClient,
		{
			WrapProvider: ({ children }) => (
				<TRPCProvider queryClient={queryClient} trpcClient={trpcRouter}>
					{children}
				</TRPCProvider>
			),
		},
	);
}

declare module "@tanstack/react-router" {
	interface Register {
		router: ReturnType<typeof createRouter>;
	}
}
