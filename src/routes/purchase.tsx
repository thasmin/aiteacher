import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import Layout from "../components/Layout";
import { useToast } from "../components/ToastContext";
import { useTRPC } from "../trpc/react";

export const Route = createFileRoute("/purchase")({
	component: RouteComponent,
	loader: async ({ context: { queryClient, session, trpc } }) => {
		await queryClient.ensureQueryData(
			trpc.titles.listWithChapters.queryOptions(),
		);
		return { session };
	},
});

function RouteComponent() {
	const { session } = Route.useLoaderData();
	const trpc = useTRPC();
	const toast = useToast();
	const titlesQuery = useQuery(trpc.titles.listWithChapters.queryOptions());
	const checkoutMutation = useMutation(
		trpc.titles.getCheckoutUrl.mutationOptions(),
	);
	const [loadingTitleId, setLoadingTitleId] = useState<number | null>(null);

	const handlePurchaseClick = async (titleId: number) => {
		setLoadingTitleId(titleId);
		try {
			const result = await checkoutMutation.mutateAsync({ titleId });
			if (result.url) window.location.href = result.url;
			else {
				toast.show("Failed to get checkout URL. Please try again.", {
					type: "error",
				});
				setLoadingTitleId(null);
			}
		} catch (error) {
			console.error("Failed to create checkout session:", error);
			toast.show("Failed to create checkout session. Please try again.", {
				type: "error",
			});
			setLoadingTitleId(null);
		}
	};

	return (
		<Layout title="Purchase Certifications" icons="titles">
			<div className="max-w-5xl mx-auto mb-8">
				<Link
					to="/certifications"
					className="inline-flex items-center gap-2 text-blue-600 hover:text-blue-800 mb-6"
				>
					<svg
						className="w-5 h-5"
						fill="none"
						stroke="currentColor"
						viewBox="0 0 24 24"
					>
						<path
							strokeLinecap="round"
							strokeLinejoin="round"
							strokeWidth={2}
							d="M10 19l-7-7m0 0l7-7m-7 7h18"
						/>
					</svg>
					Back to Certifications
				</Link>
				{!session && (
					<div className="bg-yellow-50 border border-yellow-300 rounded-lg p-6 mb-8">
						<h2 className="text-xl font-semibold text-yellow-900 mb-2">
							Account Required
						</h2>
						<p className="text-yellow-800 mb-4">
							You need to create an account to purchase certifications so we
							know who is buying and can provide access to your content.
						</p>
						<Link
							to="/login"
							search={{ back: "/purchase" }}
							className="inline-block bg-yellow-600 hover:bg-yellow-700 text-white font-semibold px-6 py-2 rounded-lg transition-colors"
						>
							Create Account or Log In
						</Link>
					</div>
				)}
				<div className="bg-blue-50 border border-blue-200 rounded-lg p-6 mb-8">
					<h2 className="text-xl font-semibold text-blue-900 mb-2">
						Purchase Individual Certifications
					</h2>
					<p className="text-blue-800">
						Select a certification below to purchase individual access. Each
						certification provides comprehensive learning materials and
						assessments so you can pass the exam for that certification.
					</p>
				</div>
			</div>

			<div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6 md:gap-12 mb-10 mx-1">
				{titlesQuery.isLoading && (
					<div className="w-full text-center text-gray-500">Loading...</div>
				)}
				{titlesQuery.data?.map((title) => (
					<button
						key={title.id}
						type="button"
						onClick={() => handlePurchaseClick(title.id)}
						disabled={!session || loadingTitleId !== null}
						className="text-left grid rounded-3xl p-2.5 shadow-lg w-[180px] md:w-[210px] h-[240px] md:h-[300px] isolate hover:shadow-2xl transition-all duration-500 hover:rotate-2 hover:disabled:rotate-0 disabled:opacity-50 disabled:cursor-not-allowed"
						style={{ background: title.color }}
					>
						<div className="rounded-2xl border border-gray-200 bg-white">
							<div
								className="h-full"
								style={{ background: `${title.color}20` }}
							>
								<div className="h-full flex flex-col justify-end p-4 gap-2 z-20">
									{loadingTitleId === title.id ? (
										<div className="flex items-center justify-center h-full">
											<div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gray-900" />
										</div>
									) : (
										<>
											<p className="text-xs text-gray-500">
												{title.tags.join(", ")}
											</p>
											<p className="font-bold">{title.name}</p>
											<p className="text-sm text-blue-600 font-semibold mt-2">
												Click to Purchase
											</p>
										</>
									)}
								</div>
							</div>
						</div>
					</button>
				))}
			</div>
		</Layout>
	);
}
