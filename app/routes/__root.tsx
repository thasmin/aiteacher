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
import { getCookie } from "@tanstack/react-start/server";
import type { ReactNode } from "react";
import { DefaultCatchBoundary } from "../components/DefaultCatchBoundary";
import { NotFound } from "../components/NotFound";
// @ts-ignore
import appCss from "../lib/global.css?url";
import { loadUser } from "../lib/serverFns";

export const userQueryOptions = (sessionId: string) => ({
	queryKey: ["session", sessionId],
	queryFn: () => loadUser(),
});
const getSessionId = createIsomorphicFn()
	.server(() => getCookie("aitSession"))
	.client(
		() =>
			document.cookie
				.split(";")
				.find((c) => c.trim().startsWith("aitSession="))
				?.split("=")[1],
	);
export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()(
	{
		head: () => ({
			meta: [
				{ charSet: "utf-8" },
				{ name: "viewport", content: "width=device-width, initial-scale=1" },
				{ title: "AI Teacher" },
			],
			links: [{ rel: "stylesheet", href: appCss }],
			scripts: [{ src: "https://unpkg.com/boxicons@2.1.4/dist/boxicons.js" }],
		}),
		beforeLoad: async ({ context: { queryClient } }) => {
			const sessionId = getSessionId() ?? "";
			await Promise.all([
				queryClient.ensureQueryData({
					queryKey: ["session"],
					queryFn: () => sessionId,
					staleTime: Number.POSITIVE_INFINITY,
				}),
				queryClient.ensureQueryData(userQueryOptions(sessionId)),
			]);
			return loadUser();
		},
		loader: async ({ context: { session } }) => {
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
	},
);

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
			<body>
				{children}
				<TanStackRouterDevtools position="bottom-right" />
				<ReactQueryDevtools buttonPosition="bottom-right" />
				<Scripts />
			</body>
		</html>
	);
}
