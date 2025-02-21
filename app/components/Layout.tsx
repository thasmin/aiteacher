import { Link } from "@tanstack/react-router";
import { loadSubscriptionUrl } from "../lib/stripeServerFns";

interface Props {
	children: React.ReactNode;
	user: {
		name: string;
		isSubscribed: boolean;
		billingPortalUrl?: string;
	} | null;
}
const Layout = ({ children, user }: Props) => {
	const handleSubscribe = async () => {
		const url = await loadSubscriptionUrl();
		if (!url) {
			console.error("No subscription url");
			return;
		}
		window.location.href = url;
	};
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
					{user ? (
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

							<Link to="/logout" className="border rounded p-1">
								Logout
							</Link>
						</>
					) : (
						<Link to="/login" className="border rounded p-1">
							Login
						</Link>
					)}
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
