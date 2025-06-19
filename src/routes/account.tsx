import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
	createFileRoute,
	Link,
	Navigate,
	redirect,
	useNavigate,
} from "@tanstack/react-router";
import { useRef, useState } from "react";
import { notifyBugsnag } from "../../postgres/utils";
import DeleteAccountModal from "../components/DeleteAccountModal";
import Layout from "../components/Layout";
import Toast, { type ToastHandle } from "../components/Toast";
import { authClient } from "../lib/authClient";
import { useTRPC } from "../trpc/react";

export const Route = createFileRoute("/account")({
	component: RouteComponent,
	loader: async ({ context: { queryClient, trpc, session }, location }) => {
		if (!session)
			throw redirect({ to: "/login", search: { back: location.pathname } });
		await queryClient.ensureQueryData(trpc.billing.isSubscribed.queryOptions());
		return { session };
	},
});

function RouteComponent() {
	const trpc = useTRPC();
	const toastRef = useRef<ToastHandle>(null);
	const queryClient = useQueryClient();
	const navigate = useNavigate();

	const isSubscribed = useQuery(trpc.billing.isSubscribed.queryOptions());

	const [showDeleteAccount, setShowDeleteAccount] = useState(false);

	const { session } = Route.useLoaderData();
	if (!session) return <Navigate to="/login" search={{ back: Route.path }} />;

	const handleSubscribe = async () => {
		try {
			window.location.href = await queryClient.fetchQuery(
				trpc.billing.subscriptionUrl.queryOptions(),
			);
		} catch (e) {
			notifyBugsnag("Error fetching subscription URL:", e);
			toastRef.current?.show(
				"Failed to open subscription page. Please try again later.",
			);
		}
	};

	const handleManageSubscription = async () => {
		try {
			const url = await queryClient.fetchQuery(
				trpc.billing.billingPortalUrl.queryOptions(),
			);
			window.open(url, "_blank");
		} catch (e) {
			notifyBugsnag("Error fetching billing portal URL:", e);
			toastRef.current?.show(
				"Failed to open billing portal. Please try again later.",
			);
		}
	};

	const handleLogout = async () => {
		await authClient.signOut();
		queryClient.clear();
		navigate({ to: "/" });
	};

	return (
		<Layout icons="account">
			<DeleteAccountModal
				show={showDeleteAccount}
				onClose={() => setShowDeleteAccount(false)}
			/>
			<Toast ref={toastRef} />
			<div className="w-4xl max-w-6xl flex flex-col gap-4 items-start p-4">
				<div className="text-xl font-bold">{session.name}</div>
				{!session.isAnonymous && (
					<div className="font-bold">{session.email}</div>
				)}

				<button
					type="button"
					onClick={handleLogout}
					className="border rounded p-1"
				>
					Logout
				</button>

				{isSubscribed.data?.isSubscribed === true && (
					<button
						type="button"
						onClick={handleManageSubscription}
						className="border rounded p-1"
					>
						Manage subscription
					</button>
				)}
				{isSubscribed.data?.isSubscribed === false && (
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

				{!session.isAnonymous && (
					<button
						type="button"
						onClick={() => setShowDeleteAccount(true)}
						className="border rounded p-1"
					>
						Delete Account
					</button>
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

						<button
							type="button"
							className="border rounded p-2"
							onClick={() => {
								// notifyBugsnag("", new Error("Test error"));
								const a = null;
								// @ts-expect-error: intentionally cause an error
								a.login();
							}}
						>
							Send an error report
						</button>
					</div>
				)}

				<Link to="/privacy" className="text-sm">
					Privacy Policy
				</Link>
				<Link to="/tos" className="text-sm">
					Terms of Service
				</Link>
			</div>
		</Layout>
	);
}
