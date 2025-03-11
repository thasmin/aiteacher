import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Suspense, useSyncExternalStore } from "react";
import { getCookie } from "vinxi/http";
import { loadSubscriptionUrl } from "../lib/stripeServerFns";
import { userQueryOptions } from "../routes/__root";

const UserSection = ({
	user,
}: {
	user: {
		name: string;
		isSubscribed: boolean;
		billingPortalUrl?: string;
		role?: string;
	} | null;
}) => {
	const handleSubscribe = async () => {
		const url = await loadSubscriptionUrl();
		if (!url) {
			console.error("No subscription url");
			return;
		}
		window.location.href = url;
	};

	if (user)
		return (
			<>
				<div>Logged in as {user.name}</div>
				{user.isSubscribed ? (
					<a href={user.billingPortalUrl} className="border rounded p-1">
						Manage subscription
					</a>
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
				<Link to="/logout" className="border rounded p-1">
					Logout
				</Link>
			</>
		);
	return (
		<Link to="/login" className="border rounded p-1">
			Login
		</Link>
	);
};

interface Props {
	children: React.ReactNode;
}
const Layout = ({ children }: Props) => {
	const sessionQuery = useQuery({
		queryKey: ["session"],
		queryFn: () => "",
		staleTime: Number.POSITIVE_INFINITY,
	});
	const userQuery = useSuspenseQuery(userQueryOptions(sessionQuery.data ?? ""));
	return (
		<div className="flex flex-col min-h-screen">
			<header className="flex items-center justify-between p-4">
				<Link to="/">
					<h1 className="text-3xl font-bold">AI Teacher</h1>
				</Link>
				<nav className="flex items-center gap-4">
					<Link to="/titles" className="border rounded p-1">
						Titles
					</Link>
					<Link to="/resources" className="border rounded p-1">
						Resources
					</Link>
					<Suspense fallback={<div>Loading...</div>}>
						<UserSection user={userQuery.data.user} />
					</Suspense>
				</nav>
			</header>
			<main className="p-4">{children}</main>
			<footer className="p-4">
				<p>Copyright © 2025 Axelby</p>
			</footer>
		</div>
	);
};

export default Layout;
