import type { QueryClient } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import {
	createRootRouteWithContext,
	HeadContent,
	Outlet,
	Scripts,
} from "@tanstack/react-router";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getHeader } from "@tanstack/react-start/server";
import type { TRPCOptionsProxy } from "@trpc/tanstack-react-query";
import LogRocket from "logrocket";
import type { ReactNode } from "react";
import { DefaultCatchBoundary } from "../components/DefaultCatchBoundary";
import { NotFound } from "../components/NotFound";
import { ToastProvider } from "../components/ToastContext";
import { auth } from "../lib/auth";
import { authClient } from "../lib/authClient";
import appCss from "../lib/global.css?url";
import { facebookPixel, googleTag, gtmTag, heapTag } from "../lib/tracking";
import type { TRPCRouter } from "../trpc/router";

declare global {
	interface Window {
		heap?: {
			identify: (id: string) => void;
			addUserProperties: (props: Record<string, string>) => void;
		};
	}
}

export const toUser = (
	session: Awaited<ReturnType<typeof auth.api.getSession>>,
) => {
	if (!session) return null;
	return {
		id: session.session.id,
		userId: session.user.id,
		name: session.user.name,
		email: session.user.email,
		isAnonymous: session.user.isAnonymous ?? false,
		stripeCustomerId: session.user.stripe_customer_id,
		role: session.user.role,
	};
};

const getSession = createIsomorphicFn()
	.server(() => {
		const cookie =
			getHeader("cookie")
				?.split(";")
				.find((c) => c.trim().startsWith("better-auth")) ?? "";
		if (!cookie) return null;
		const headers = new Headers({ cookie });
		return auth.api.getSession({ headers }).then((s) => toUser(s));
	})
	// biome-ignore lint/suspicious/noExplicitAny: data has necessary fields
	.client(() => authClient.getSession().then((s) => toUser(s.data as any)));

export const Route = createRootRouteWithContext<{
	queryClient: QueryClient;
	trpc: TRPCOptionsProxy<TRPCRouter>;
}>()({
	head: () => ({
		meta: [
			{ charSet: "utf-8" },
			{ name: "viewport", content: "width=device-width, initial-scale=1" },
			{ title: "Knowledge Gap Guide" },
		],
		links: [{ rel: "stylesheet", href: appCss }],
		scripts: [
			{ children: facebookPixel },
			gtmTag,
			{ children: googleTag },
			{ children: heapTag },
		],
	}),
	beforeLoad: async ({ context: { queryClient, trpc } }) => {
		const session = await getSession();
		await queryClient.ensureQueryData({
			queryKey: trpc.session.getSession.queryKey(),
			queryFn: () => session,
		});
		return { session };
	},
	loader: async ({ context: { session } }) => {
		if (session && !session.isAnonymous) {
			LogRocket.identify(session.userId, {
				name: session.name,
				email: session.email,
			});
			if (typeof window !== "undefined" && window.heap) {
				window.heap.identify(session.userId);
				window.heap.addUserProperties({
					name: session.name,
					email: session.email,
				});
			}
		}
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
			<body className="text-[#1A1D20] bg-gray-300">
				<TanStackRouterDevtools position="bottom-right" />
				<ReactQueryDevtools buttonPosition="bottom-right" />
				<div className="bg-gradient-to-b from-[#D9D9D9] to-gray-300 bg-no-repeat">
					<ToastProvider>{children}</ToastProvider>
				</div>
				<Scripts />
			</body>
		</html>
	);
}
