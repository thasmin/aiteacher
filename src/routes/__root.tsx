import Bugsnag from "@bugsnag/js";
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import {
	createRootRouteWithContext,
	HeadContent,
	Outlet,
	Scripts,
} from "@tanstack/react-router";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import type { TRPCOptionsProxy } from "@trpc/tanstack-react-query";
import type { ReactNode } from "react";
import React, { useEffect, useState } from "react";
import { DefaultCatchBoundary } from "../components/DefaultCatchBoundary";
import FeedbackButton, { FeedbackProvider } from "../components/FeedbackButton";
import { NotFound } from "../components/NotFound";
import { ToastProvider } from "../components/ToastContext";
import { auth } from "../lib/auth";
import { authClient } from "../lib/authClient";
import appCss from "../lib/global.css?url";
import { identifyUser, initTracking } from "../lib/tracking";
import { trpcClient, TRPCProvider } from "../trpc/react";
import type { TRPCRouter } from "../trpc/router";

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
	.server(() =>
		auth.api
			.getSession({ headers: getRequestHeaders() })
			.then((s) => toUser(s)),
	)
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
		links: [
			// Preconnect to Google Fonts for faster font loading
			{ rel: "preconnect", href: "https://fonts.googleapis.com" },
			{
				rel: "preconnect",
				href: "https://fonts.gstatic.com",
				crossOrigin: "anonymous",
			},
			// Load fonts
			{
				rel: "stylesheet",
				href: "https://fonts.googleapis.com/css2?family=Geist:wght@100..900&display=swap",
			},
			{
				rel: "stylesheet",
				href: "https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&display=swap",
			},
			// Main app styles
			{ rel: "stylesheet", href: appCss },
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
	const { session } = Route.useRouteContext();

	// Initialize tracking scripts once after hydration
	useEffect(() => {
		if (!import.meta.env.PROD) return;
		initTracking();
	}, []);

	// Identify user in LogRocket when session changes
	useEffect(() => {
		if (!import.meta.env.PROD || !session || session.isAnonymous) return;
		identifyUser(session);
	}, [session]);

	return (
		<RootDocument>
			<Outlet />
		</RootDocument>
	);
}

const BugsnagErrorBoundary =
	import.meta.env.PROD && typeof window !== "undefined"
		? (Bugsnag.getPlugin("react")?.createErrorBoundary(React) ?? React.Fragment)
		: React.Fragment;

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
	const { queryClient } = Route.useRouteContext();
	const [feedbackOpen, setFeedbackOpen] = useState(false);

	return (
		<html lang="en">
			<head>
				<HeadContent />
			</head>
			<body className="text-[#1A1D20]">
				<BugsnagErrorBoundary>
					<QueryClientProvider client={queryClient}>
						<TanStackRouterDevtools position="bottom-right" />
						<ReactQueryDevtools buttonPosition="bottom-right" />
						<TRPCProvider queryClient={queryClient} trpcClient={trpcClient}>
							<FeedbackProvider openFeedback={() => setFeedbackOpen(true)}>
								<ToastProvider>{children}</ToastProvider>
								<FeedbackButton
									open={feedbackOpen}
									onOpenChange={setFeedbackOpen}
								/>
							</FeedbackProvider>
						</TRPCProvider>
						<Scripts />
					</QueryClientProvider>
				</BugsnagErrorBoundary>
			</body>
		</html>
	);
}
