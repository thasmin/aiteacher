import { Link } from "@tanstack/react-router";
import { loadSubscriptionUrl, loadUserSubscribed } from "../lib/stripe";
import { useQuery } from "@tanstack/react-query";

interface Props {
	children: React.ReactNode;
	user: { name: string } | null;
}
const Layout = ({ children, user }: Props) => {
	const isSubscribedQuery = useQuery({
		queryKey: ["isSubscribed"],
		queryFn: () => {
			console.log("x");
			return loadUserSubscribed();
		},
	});
	console.log("isSubscribedQuery", isSubscribedQuery);
	const handleSubscribe = async () => {
		console.log("handleSubscribe");
		const url = await loadSubscriptionUrl();
		console.log(url);
	};
	return (
		<div className="flex flex-col min-h-screen">
			<header className="flex items-center justify-between p-4">
				<Link to="/">
					<h1 className="text-3xl font-bold">AI Teacher</h1>
				</Link>
				<nav className="flex items-center gap-4">
					<Link to="/" className="border rounded p-1">
						Home
					</Link>
					{user ? (
						<>
							<div>Logged in as {user.name}</div>
							{isSubscribedQuery.data ? (
								<div>You are subscribed</div>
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
