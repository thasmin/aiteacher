import { useQueryClient } from "@tanstack/react-query";
import {
	Link,
	Navigate,
	createFileRoute,
	redirect,
	useNavigate,
} from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import Layout from "../components/Layout";
import { authClient } from "../lib/authClient";
import {
	createBillingPortalUrl,
	loadSubscriptionUrl,
} from "../lib/stripeServerFns";

export const Route = createFileRoute("/account")({
	component: RouteComponent,
	loader: async ({ context: { session } }) => {
		if (!session) throw redirect({ href: "/login" });
		return { session };
	},
});

function RouteComponent() {
	const { session } = Route.useLoaderData();
	if (!session) return <Navigate to="/login" />;

	const handleSubscribe = async () => {
		const url = await loadSubscriptionUrl();
		if (!url) {
			console.error("No subscription url");
			return;
		}
		window.location.href = url;
	};
	const getBillingPortalUrl = useServerFn(createBillingPortalUrl);
	const handleManageSubscription = async () => {
		const result = await getBillingPortalUrl();
		if (result.success && result.url) {
			window.open(result.url, "_blank");
		} else {
			alert(`Error: ${result.error || "Could not create billing portal URL"}`);
		}
	};

	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const handleLogout = async () => {
		await authClient.signOut();
		queryClient.clear();
		navigate({ to: "/" });
	};

	return (
		<Layout icons="account">
			<div className="w-4xl max-w-6xl flex flex-col gap-4 items-start p-4">
				<div className="text-xl font-bold">{session.name}</div>

				<button
					type="button"
					onClick={handleLogout}
					className="border rounded p-1"
				>
					Logout
				</button>

				{session.isSubscribed ? (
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

				{session.role === "admin" && (
					<div className="flex flex-col gap-4 items-start">
						<div className="text-xl font-bold">Admin</div>
						<Link to="/admin/los" className="border rounded p-2">
							Learning Objectives
						</Link>
						<Link to="/admin/users" className="border rounded p-2">
							Users
						</Link>
					</div>
				)}
			</div>
		</Layout>
	);
}
