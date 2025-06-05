import * as Toast from "@radix-ui/react-toast";
import type { QueryClient } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import {
	HeadContent,
	Outlet,
	Scripts,
	createRootRouteWithContext,
} from "@tanstack/react-router";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getHeader } from "@tanstack/react-start/server";
import type { TRPCOptionsProxy } from "@trpc/tanstack-react-query";
import type { ReactNode } from "react";
import { DefaultCatchBoundary } from "../components/DefaultCatchBoundary";
import { NotFound } from "../components/NotFound";
// @ts-ignore
import appCss from "../lib/global.css?url";
import type { TRPCRouter } from "../trpc/router";

const getCookie = createIsomorphicFn()
	.client(() => document.cookie)
	.server(() => getHeader("cookie") ?? "");
const getAuthCookie = () =>
	getCookie()
		.split(";")
		.find((c) => c.trim().startsWith("better-auth")) ?? "";

export const Route = createRootRouteWithContext<{
	queryClient: QueryClient;
	trpc: TRPCOptionsProxy<TRPCRouter>;
}>()({
	head: () => ({
		meta: [
			{ charSet: "utf-8" },
			{ name: "viewport", content: "width=device-width, initial-scale=1" },
			{ title: "AI Teacher" },
		],
		links: [{ rel: "stylesheet", href: appCss }],
		scripts: [{ src: "https://unpkg.com/boxicons@2.1.4/dist/boxicons.js" }],
	}),
	beforeLoad: async ({ context: { queryClient, trpc } }) => {
		const session = await queryClient.fetchQuery(
			trpc.session.getSession.queryOptions(getAuthCookie(), {
				staleTime: 1000 * 60 * 60 * 24, // better-auth session is 7 days
			}),
		);
		return { session };
	},
	errorComponent: (props) => {
		return (
			<RootDocument>
				<DefaultCatchBoundary {...props} />
			</RootDocument>
		);
	},
	notFoundComponent: () => <NotFound />,
	component: RootComponent,
});

function RootComponent() {
	return (
		<RootDocument>
			<Outlet />
		</RootDocument>
	);
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
	return (
		<html lang="en">
			<head>
				<HeadContent />
			</head>
			<body className="bg-[#D9D9D9]">
				<Toast.Provider>
					<Toast.Viewport className="fixed left-1/2 -translate-x-1/2 z-50 top-[20px]" />
					{children}
				</Toast.Provider>
				<TanStackRouterDevtools position="bottom-right" />
				<ReactQueryDevtools buttonPosition="bottom-right" />
				<Scripts />
			</body>
		</html>
	);
}
