import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import {
	createTRPCClient,
	httpBatchStreamLink,
	httpSubscriptionLink,
	splitLink,
} from "@trpc/client";
import { createTRPCContext } from "@trpc/tanstack-react-query";
import superjson from "superjson";
import type { TRPCRouter } from "./router";

export const { TRPCProvider, useTRPC } = createTRPCContext<TRPCRouter>();

const getUrl = createIsomorphicFn()
	.client(() => "/api/trpc")
	.server(() => `http://localhost:${process.env.PORT}/api/trpc`);
const url = getUrl();
const getIncomingHeaders = createIsomorphicFn()
	.client(() => ({}))
	.server(() => getRequestHeaders());

export const trpcClient = createTRPCClient<TRPCRouter>({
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
				headers: getIncomingHeaders,
			}),
		}),
	],
});
