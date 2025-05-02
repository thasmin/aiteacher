import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Suspense } from "react";
import {
	authClient,
	useSessionQuery,
	useSessionSuspenseQuery,
} from "../lib/authClient";
import {
	createBillingPortalUrl,
	loadSubscriptionUrl,
} from "../lib/stripeServerFns";

const UserSection: React.FC = () => {
	const sessionQuery = useSessionSuspenseQuery();
	const getBillingPortalUrl = useServerFn(createBillingPortalUrl);
	const handleSubscribe = async () => {
		const url = await loadSubscriptionUrl();
		if (!url) {
			console.error("No subscription url");
			return;
		}
		window.location.href = url;
	};

	const handleManageSubscription = async () => {
		const result = await getBillingPortalUrl();
		if (result.success && result.url) {
			window.open(result.url, "_blank");
		} else {
			alert(`Error: ${result.error || "Could not create billing portal URL"}`);
		}
	};

	const queryClient = useQueryClient();
	const logout = async () => {
		await authClient.signOut();
		queryClient.invalidateQueries();
	};

	const user = sessionQuery.data;
	if (user)
		return (
			<>
				<div>Logged in as {user.name}</div>
				{user.isSubscribed ? (
					<button
						type="button"
						onClick={handleManageSubscription}
						className="border rounded p-1"
					>
						Manage subscription
					</button>
				) : (
					<div>
						<div>You are not subscribed</div>
						<button
							type="button"
							className="border rounded p-1"
							onClick={handleSubscribe}
						>
							Subscribe
						</button>
					</div>
				)}

				{user.role === "admin" && (
					<Link to="/admin" className="border rounded p-1">
						Admin
					</Link>
				)}
				<button type="button" onClick={logout} className="border rounded p-1">
					Logout
				</button>
			</>
		);
	return (
		<Link to="/login" className="border rounded p-1">
			Login
		</Link>
	);
};

interface Props {
	title?: React.ReactNode;
	children: React.ReactNode;
}
const Layout = ({ title, children }: Props) => {
	const session = useSessionQuery();
	return (
		<div className="flex flex-col min-h-screen bg-[#D9D9D9]">
			<header className="flex items-center justify-between p-4">
				<Link
					to="/title/$titleId"
					params={{ titleId: session.data?.titleId ?? 1 }}
					viewTransition
				>
					<h1 className="text-3xl font-bold">AI Teacher</h1>
				</Link>
				{title}
				<nav className="flex items-center gap-4">
					<Link to="/titles" className="border rounded p-1" viewTransition>
						Titles
					</Link>
					<Suspense fallback={<div>Loading...</div>}>
						<UserSection />
					</Suspense>
				</nav>
			</header>
			<main className="p-4 flex-1 max-w-6xl mx-auto">{children}</main>
			<footer className="p-4">
				<p>Copyright © 2025 Axelby</p>
			</footer>
		</div>
	);
};

export default Layout;
