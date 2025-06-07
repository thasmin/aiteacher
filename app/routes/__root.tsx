import { WebServiceClient } from "@maxmind/geoip2-node";
import * as Toast from "@radix-ui/react-toast";
import type { QueryClient } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import {
	HeadContent,
	Outlet,
	Scripts,
	createRootRouteWithContext,
	redirect,
} from "@tanstack/react-router";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getHeader, getRequestIP } from "@tanstack/react-start/server";
import type { TRPCOptionsProxy } from "@trpc/tanstack-react-query";
import type { ReactNode } from "react";
import { DefaultCatchBoundary } from "../components/DefaultCatchBoundary";
import { NotFound } from "../components/NotFound";
import { auth } from "../lib/auth";
import { authClient } from "../lib/authClient";
// @ts-ignore
import appCss from "../lib/global.css?url";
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
		titleId: session.session.title_id ?? undefined,
	};
};

const allowedIPs = ["::1", "127.0.0.1"];
const publicPaths = ["/", "/geo-blocked"];
const allowedCountries = ["US", "CA"];
const geoCache = new Map<string, { country: string; timestamp: number }>();
const CACHE_TTL = 60 * 60 * 1000; // 1 hour

const getCountry = createIsomorphicFn().server(async (pathname: string) => {
	if (publicPaths.includes(pathname)) return;
	const ipAddress = getRequestIP();
	if (!ipAddress) throw redirect({ to: "/geo-blocked" });
	if (allowedIPs.includes(ipAddress)) return;

	const cached = geoCache.get(ipAddress);
	if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
		if (!allowedCountries.includes(cached.country))
			throw redirect({ to: "/geo-blocked" });
		return;
	}

	const accountId = process.env.MAXMIND_ACCOUNT_ID;
	const licenseKey = process.env.MAXMIND_LICENSE_KEY;
	if (!accountId || !licenseKey) {
		console.error("MaxMind credentials not configured");
		return;
	}

	try {
		const client = new WebServiceClient(accountId, licenseKey);
		const country = await client.country(ipAddress);
		const countryCode = country.country?.isoCode ?? "";

		geoCache.set(ipAddress, { country: countryCode, timestamp: Date.now() });
		if (!allowedCountries.includes(countryCode))
			throw redirect({ to: "/geo-blocked" });
	} catch (error) {
		console.error("MaxMind API error:", error);
		return;
	}
});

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
			{ title: "AI Teacher" },
		],
		links: [{ rel: "stylesheet", href: appCss }],
		scripts: [{ src: "https://unpkg.com/boxicons@2.1.4/dist/boxicons.js" }],
	}),
	beforeLoad: async ({ context: { queryClient, trpc }, location }) => {
		await getCountry(location.pathname);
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
