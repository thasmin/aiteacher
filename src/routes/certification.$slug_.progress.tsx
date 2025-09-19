import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Navigate, redirect } from "@tanstack/react-router";
import { useSubscription } from "@trpc/tanstack-react-query";
import { useState } from "react";
import Layout from "../components/Layout";
import LoadingModal from "../components/LoadingModal";
import Paywall from "../components/Paywall";
import AllDone from "../components/progress/AllDone";
import CommonProgress from "../components/progress/CommonProgress";
import NeedsAssessment from "../components/progress/NeedsAssessment";
import SuggestAssignment from "../components/progress/SuggestAssignment";
import SuggestLO from "../components/progress/SuggestLO";
import { properCase, stripedBorderStyle } from "../lib/clientUtils";
import { useTRPC } from "../trpc/react";

export const Route = createFileRoute("/certification/$slug_/progress")({
	component: RouteComponent,
	loader: async ({
		context: { queryClient, session, trpc },
		params: { slug },
		location,
	}) => {
		if (!session)
			throw redirect({ to: "/login", search: { back: location.pathname } });
		await queryClient.ensureQueryData(
			trpc.titles.progress.queryOptions({ slug }),
		);
	},
});

function RouteComponent() {
	const trpc = useTRPC();
	const [showPaywall, setShowPaywall] = useState(false);
	const [streamingFeedback, setStreamingFeedback] = useState("");
	const [feedbackComplete, setFeedbackComplete] = useState(true);

	const { slug } = Route.useParams();
	const query = useQuery(trpc.titles.progress.queryOptions({ slug }));
	const knowledgeGap =
		query.data?.common?.lastActivity.knowledgeGap ?? streamingFeedback;

	const chapterFeedbackId =
		query.data?.common?.lastActivity.activity === "assessment"
			? query.data?.common?.lastActivity.chapterId
			: undefined;
	// Subscribe to chapter completion feedback
	useSubscription(
		trpc.chapters.completionFeedbackSubscription.subscriptionOptions(
			{ chapterId: chapterFeedbackId ?? 0 },
			{
				onData: (data) => {
					setStreamingFeedback(data.knowledgeGap);
					setFeedbackComplete(data.isComplete);
				},
			},
		),
	);

	if (query.isLoading)
		return (
			<Layout>
				<LoadingModal show={true} />
			</Layout>
		);

	const data = query.data;
	if (!data) {
		return (
			<Layout>
				<div>Something went wrong</div>
			</Layout>
		);
	}
	if (data.status === "no-chapter")
		return <Navigate to="/certification/$slug" params={{ slug }} />;

	return (
		<Layout
			title={data.common ? `${data.common.titleName} Progress` : ""}
			backTo={`/certification/${slug}`}
		>
			<Paywall
				show={showPaywall}
				onClose={() => setShowPaywall(false)}
				title={
					data.common
						? {
								id: data.common.titleId,
								name: data.common.titleName,
								slug,
							}
						: undefined
				}
			/>

			<div className="max-w-3xl mx-auto">
				<div
					className="rounded-4xl p-2.5 mb-6"
					style={stripedBorderStyle("#71BBD1")}
				>
					<div className="rounded-3xl bg-white p-6 shadow-md">
						{data.common && (
							<div className="text-2xl font-bold mb-3 flex gap-2 flex-col md:flex-row">
								<div>
									🎉 {properCase(data.common.lastActivity.activity)} finished!
								</div>
								{(data.common.lastActivity.score ?? 0) >= 90 && (
									<div>Great job!</div>
								)}
							</div>
						)}

						{knowledgeGap && (
							<div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-4">
								<div className="text-lg text-blue-800 leading-relaxed">
									{knowledgeGap}
									{!feedbackComplete && (
										<svg
											className="animate-spin h-4 w-4"
											fill="none"
											viewBox="0 0 24 24"
										>
											<circle
												className="opacity-25"
												cx="12"
												cy="12"
												r="10"
												stroke="currentColor"
												strokeWidth="4"
											/>
											<path
												className="opacity-75"
												fill="currentColor"
												d="m4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
											/>
										</svg>
									)}
								</div>
							</div>
						)}

						<div className="my-4 h-0.5 rounded-full bg-gray-400" />

						{data.status === "needs-assessment" && (
							<NeedsAssessment data={data} titleSlug={slug} />
						)}

						{data.status === "suggest-assessment" && (
							<SuggestAssignment data={data} titleSlug={slug} />
						)}

						{data.status === "suggest-lo" && (
							<SuggestLO
								data={data}
								titleSlug={slug}
								onShowPaywall={() => setShowPaywall(true)}
							/>
						)}

						{data.status === "all-done" && <AllDone titleSlug={slug} />}

						<div className="my-4 h-0.5 rounded-full bg-gray-400" />

						<CommonProgress
							data={data.common}
							titleSlug={slug}
							onShowPaywall={() => setShowPaywall(true)}
						/>
					</div>
				</div>
			</div>
		</Layout>
	);
}
