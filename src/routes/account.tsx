import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	createFileRoute,
	Link,
	Navigate,
	redirect,
	useNavigate,
} from "@tanstack/react-router";
import { useState } from "react";
import { notifyBugsnag } from "../../postgres/utils";
import DeleteAccountModal from "../components/DeleteAccountModal";
import Layout from "../components/Layout";
import { useToast } from "../components/ToastContext";
import { authClient } from "../lib/authClient";
import { toError } from "../lib/errors";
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
	const toast = useToast();
	const queryClient = useQueryClient();
	const navigate = useNavigate();

	const { session } = Route.useLoaderData();
	const isSubscribed = useQuery(trpc.billing.isSubscribed.queryOptions());

	const [showDeleteAccount, setShowDeleteAccount] = useState(false);

	const createSubscriptionUrl = useMutation(
		trpc.billing.subscriptionUrl.mutationOptions(),
	);
	const handleSubscribe = async () => {
		try {
			window.location.href = await createSubscriptionUrl.mutateAsync({});
		} catch (e) {
			notifyBugsnag("Error fetching subscription URL:", toError(e));
			toast.show("Failed to open subscription page. Please try again later.", {
				type: "error",
			});
		}
	};

	const handleManageSubscription = async () => {
		try {
			const url = await queryClient.fetchQuery(
				trpc.billing.billingPortalUrl.queryOptions(),
			);
			window.open(url, "_blank");
		} catch (e) {
			notifyBugsnag("Error fetching billing portal URL:", toError(e));
			toast.show("Failed to open billing portal. Please try again later.", {
				type: "error",
			});
		}
	};

	const handleLogout = async () => {
		await authClient.signOut();
		queryClient.clear();
		navigate({ to: "/" });
	};

	if (!session) return <Navigate to="/login" search={{ back: Route.path }} />;

	return (
		<Layout>
			<DeleteAccountModal
				show={showDeleteAccount}
				onClose={() => setShowDeleteAccount(false)}
			/>
			<div className="max-w-3xl mx-auto">
				<div className="rounded-3xl bg-white p-6 mb-6 shadow-md">
					<h1 className="text-2xl font-bold mb-4">Account Information</h1>

					<div className="flex flex-col gap-4 mb-6">
						<div className="flex flex-col">
							<div className="text-lg font-bold">{session.name}</div>
							{!session.isAnonymous && (
								<div className="text-gray-600">{session.email}</div>
							)}
						</div>

						<div className="flex flex-wrap gap-3 mt-2">
							<button
								type="button"
								onClick={handleLogout}
								className="text-sm text-[#5599B4] border-2 border-[#5599B4] rounded-full px-4 py-2 font-semibold"
							>
								Logout
							</button>
						</div>
					</div>

					<div className="h-0.5 bg-[#F0F0F0] my-6" />

					<div className="mb-6">
						<h2 className="text-xl font-bold mb-4">Subscription</h2>
						{isSubscribed.data?.isSubscribed === true && (
							<div className="flex flex-col gap-3">
								<div className="flex items-center gap-2">
									<div className="w-3 h-3 rounded-full bg-[#01295F]" />
									<span className="font-semibold text-[#01295F]">
										Active Subscription
									</span>
								</div>
								<button
									type="button"
									onClick={handleManageSubscription}
									className="bg-[#5599B4] text-white rounded-full px-4 py-2 font-semibold w-fit"
								>
									Manage Subscription
								</button>
							</div>
						)}
						{isSubscribed.data?.isSubscribed === false && (
							<div className="flex flex-col gap-3">
								<div className="flex items-center gap-2">
									<div className="w-3 h-3 rounded-full bg-[#FFB30F]" />
									<span className="font-semibold text-[#FFB30F]">
										Not Subscribed
									</span>
								</div>
								<button
									type="button"
									className="bg-[#5599B4] text-white rounded-full px-4 py-2 font-semibold w-fit"
									onClick={handleSubscribe}
								>
									Subscribe Now
								</button>
							</div>
						)}
					</div>

					{session.role === "admin" && (
						<>
							<div className="h-0.5 bg-[#F0F0F0] my-6" />

							<div className="mb-6">
								<h2 className="text-xl font-bold mb-4">Admin Controls</h2>
								<div className="flex flex-wrap gap-3">
									<Link
										to="/admin/analytics"
										className="bg-[#5599B4] text-white rounded-full px-4 py-2 font-semibold"
									>
										Analytics
									</Link>
									<Link
										to="/admin/titles"
										className="bg-[#5599B4] text-white rounded-full px-4 py-2 font-semibold"
									>
										Titles
									</Link>
									<Link
										to="/admin/los"
										className="bg-[#5599B4] text-white rounded-full px-4 py-2 font-semibold"
									>
										Learning Objectives
									</Link>
									<Link
										to="/admin/users"
										className="bg-[#5599B4] text-white rounded-full px-4 py-2 font-semibold"
									>
										Users
									</Link>
									<Link
										to="/admin/playground"
										className="bg-[#5599B4] text-white rounded-full px-4 py-2 font-semibold"
									>
										Playground
									</Link>
									<button
										type="button"
										className="text-sm text-[#5599B4] border-2 border-[#5599B4] rounded-full px-4 py-2 font-semibold"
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
							</div>
						</>
					)}

					{!session.isAnonymous && (
						<>
							<div className="h-0.5 bg-[#F0F0F0] my-6" />
							<div className="mb-6">
								<h2 className="text-xl font-bold mb-4">Delete Account</h2>

								<button
									type="button"
									onClick={() => setShowDeleteAccount(true)}
									className="text-sm text-[#FD151B] border-2 border-[#FD151B] rounded-full px-4 py-2 font-semibold"
								>
									Delete Account
								</button>
							</div>
						</>
					)}

					<div className="h-0.5 bg-[#F0F0F0] my-6" />

					<div className="flex gap-4 text-sm text-gray-500">
						<Link to="/privacy" className="hover:text-[#5599B4]">
							Privacy Policy
						</Link>
						<Link to="/tos" className="hover:text-[#5599B4]">
							Terms of Service
						</Link>
					</div>
				</div>
			</div>
		</Layout>
	);
}
