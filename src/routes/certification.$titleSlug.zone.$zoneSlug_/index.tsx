import { useQuery } from "@tanstack/react-query";
import {
	createFileRoute,
	Link,
	redirect,
	useNavigate,
} from "@tanstack/react-router";
import { TRPCClientError } from "@trpc/client";
import clsx from "clsx";
import { useState } from "react";
import * as z from "zod/v4";
import Layout from "../../components/Layout";
import Paywall from "../../components/Paywall";
import { useTRPC } from "../../trpc/react";

export const Route = createFileRoute(
	"/certification/$titleSlug/zone/$zoneSlug_/",
)({
	component: RouteComponent,
	params: z.object({
		titleSlug: z.string(),
		zoneSlug: z.string(),
	}),
	loader: async ({
		context: { queryClient, trpc, session },
		params: { titleSlug, zoneSlug },
		location,
	}) => {
		if (!session)
			throw redirect({ to: "/login", search: { back: location.pathname } });

		// Use fetchQuery to handle errors gracefully
		const queryOptions = trpc.zones.detail.queryOptions({ titleSlug, zoneSlug });
		const result = await queryClient.fetchQuery({
			...queryOptions,
			retry: false,
		}).catch((error) => {
			// Check for FORBIDDEN error
			const isForbidden =
				(error instanceof TRPCClientError &&
					error.data?.code === "FORBIDDEN") ||
				(error &&
					typeof error === "object" &&
					"data" in error &&
					(error as { data?: { code?: string } }).data?.code === "FORBIDDEN");

			if (isForbidden) {
				// The cause is in error.data.cause (added by our error formatter)
				const errorData = error?.data as { cause?: { titleId: number; titleName: string; titleSlug: string; price: number; currency: string } } | undefined;
				const cause = errorData?.cause;
				return {
					__forbidden: true,
					accessDenied: cause
						? {
								titleId: cause.titleId,
								titleName: cause.titleName,
								titleSlug: cause.titleSlug,
								price: cause.price,
								currency: cause.currency,
							}
						: null,
				};
			}
			// For any other error, return a generic access denied state
			console.error("Zone loader error:", error);
			return {
				__forbidden: true,
				accessDenied: {
					titleId: 0,
					titleName: "Unknown",
					titleSlug: titleSlug,
					price: 0,
					currency: "USD",
				},
			};
		});

		// Check if we got a forbidden response
		if (result && typeof result === "object" && "__forbidden" in result) {
			const forbiddenResult = result as { accessDenied: { titleId: number; titleName: string; titleSlug: string; price: number; currency: string } | null };
			return {
				session,
				accessDenied: forbiddenResult.accessDenied,
			};
		}

		return { session, accessDenied: null };
	},
});

function RouteComponent() {
	const { titleSlug, zoneSlug } = Route.useParams();
	const { accessDenied } = Route.useLoaderData();
	const trpc = useTRPC();
	const navigate = useNavigate();
	const [showPaywall, setShowPaywall] = useState(!!accessDenied);

	const { data } = useQuery({
		...trpc.zones.detail.queryOptions({ titleSlug, zoneSlug }),
		enabled: !accessDenied,
	});

	// Show access denied state
	if (accessDenied) {
		return (
			<Layout title="Zone Locked" backTo={`/certification/${titleSlug}`}>
				<div className="max-w-xl mx-auto text-center py-12">
					<div className="w-16 h-16 bg-gray-200 rounded-full flex items-center justify-center mx-auto mb-6">
						<svg
							className="w-8 h-8 text-gray-500"
							fill="none"
							viewBox="0 0 24 24"
							stroke="currentColor"
						>
							<path
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeWidth={2}
								d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
							/>
						</svg>
					</div>
					<h1 className="text-2xl font-bold mb-4" data-testid="zone-locked-heading">This Zone is Locked</h1>
					<p className="text-gray-600 mb-8">
						Purchase the {accessDenied.titleName} to unlock all zones and
						continue your learning journey.
					</p>
					<button
						type="button"
						onClick={() => setShowPaywall(true)}
						className="px-8 py-3 bg-amber-500 text-white rounded-xl font-medium hover:bg-amber-600 transition-all"
					>
						Unlock Now
					</button>
				</div>

				<Paywall
					show={showPaywall}
					onClose={() => setShowPaywall(false)}
					title={{
						id: accessDenied.titleId,
						name: accessDenied.titleName,
						slug: accessDenied.titleSlug,
						price: accessDenied.price,
					}}
				/>
			</Layout>
		);
	}

	if (!data) return null;

	const { zone, title, alus } = data;

	return (
		<Layout
			title={`Zone ${zone.num}: ${zone.name}`}
			backTo={`/certification/${titleSlug}`}
		>
			<div className="max-w-3xl mx-auto">
				<div className="mb-8">
					<p className="text-sm text-gray-500 mb-2">{title.name}</p>
					<h1 className="text-2xl font-bold mb-2">
						Zone {zone.num}: {zone.name}
					</h1>
					{zone.description && (
						<p className="text-gray-600">{zone.description}</p>
					)}
				</div>

				<div className="space-y-4">
					<h2 className="font-semibold text-lg">Learning Units</h2>

					{alus.map((alu) => (
						<div
							key={alu.id}
							className={clsx(
								"p-4 rounded-xl border transition-all",
								alu.isComplete
									? "bg-green-50 border-green-200"
									: alu.isStarted
										? "bg-amber-50 border-amber-200"
										: "bg-white border-gray-200",
							)}
						>
							<div className="flex items-center justify-between">
								<Link
									to="/certification/$titleSlug/zone/$zoneSlug/alu/$aluSlug"
									params={{
										titleSlug,
										zoneSlug,
										aluSlug: alu.slug,
									}}
									className="flex-1 hover:opacity-70 transition-opacity"
								>
									<span className="text-sm text-gray-500">ALU {alu.num}</span>
									<h3 className="font-medium">{alu.name}</h3>
								</Link>
								<div className="flex items-center gap-2 shrink-0">
									{alu.isComplete && (
										<>
											<span className="text-green-600 text-sm font-medium flex items-center gap-1">
												<svg
													className="w-5 h-5"
													fill="none"
													viewBox="0 0 24 24"
													stroke="currentColor"
												>
													<path
														strokeLinecap="round"
														strokeLinejoin="round"
														strokeWidth={2}
														d="M5 13l4 4L19 7"
													/>
												</svg>
												Complete
											</span>
											<button
												type="button"
												onClick={(e) => {
													e.preventDefault();
													e.stopPropagation();
													navigate({
														to: "/certification/$titleSlug/zone/$zoneSlug/alu/$aluSlug/flashcards",
														params: {
															titleSlug,
															zoneSlug,
															aluSlug: alu.slug,
														},
													});
												}}
												className="px-3 py-1.5 bg-amber-100 text-amber-700 rounded-lg hover:bg-amber-200 transition-colors relative z-10 text-sm font-medium"
											>
												Flashcards
											</button>
										</>
									)}
									{alu.isStarted && !alu.isComplete && (
										<span className="text-amber-600 text-sm font-medium">
											In Progress
										</span>
									)}
									<Link
										to="/certification/$titleSlug/zone/$zoneSlug/alu/$aluSlug"
										params={{
											titleSlug,
											zoneSlug,
											aluSlug: alu.slug,
										}}
										className="px-3 py-1.5 bg-gray-100 text-gray-600 rounded-lg hover:bg-gray-200 transition-colors text-sm font-medium"
									>
										{alu.isComplete
											? "Review"
											: alu.isStarted
												? "Continue"
												: "Start"}
									</Link>
								</div>
							</div>
						</div>
					))}

					{alus.length === 0 && (
						<p className="text-gray-500 text-center py-8">
							No learning units available in this zone yet.
						</p>
					)}
				</div>
			</div>
		</Layout>
	);
}
