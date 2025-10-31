import { useMutation, useQuery } from "@tanstack/react-query";
import {
	createFileRoute,
	Navigate,
	redirect,
	useRouter,
} from "@tanstack/react-router";
import { useSubscription } from "@trpc/tanstack-react-query";
import { useState } from "react";
import Layout from "../components/Layout";
import LoadingModal from "../components/LoadingModal";
import Paywall from "../components/Paywall";
import LOLink from "../components/progress/LOLink";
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

const ReviewFlashcardsButton: React.FC<{
	titleSlug: string;
	chapterSlug: string;
}> = ({ titleSlug, chapterSlug }) => {
	const router = useRouter();

	return (
		<button
			type="button"
			onClick={() =>
				router.navigate({
					to: "/certification/$titleSlug/chapter/$chapterSlug/flashcards",
					params: { titleSlug, chapterSlug },
				})
			}
			className="px-6 py-3 bg-sky-dark hover:bg-sky text-white rounded-lg font-semibold disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
		>
			Review Flashcards
			<svg className="w-5 h-5 fill-none" viewBox="0 0 25 26">
				<title>Arrow right</title>
				<path
					d="M14.1128 6.30966L20.5311 13.5381M20.5311 13.5381L13.6242 20.3011M20.5311 13.5381L4.54086 12.9797"
					stroke="white"
					strokeWidth="2"
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</svg>
		</button>
	);
};

const ChapterReviewButton: React.FC<{
	titleSlug: string;
	chapterSlug: string;
}> = ({ titleSlug, chapterSlug }) => {
	const trpc = useTRPC();
	const router = useRouter();
	const [isGeneratingReview, setIsGeneratingReview] = useState(false);
	const generateReviewMutation = useMutation(
		trpc.chapters.generateChapterReview.mutationOptions({
			onMutate: () => setIsGeneratingReview(true),
			onSuccess: () => {
				setIsGeneratingReview(false);
				router.navigate({
					to: "/certification/$titleSlug/chapter/$chapterSlug/review",
					params: { titleSlug, chapterSlug },
				});
			},
			onError: () => {
				setIsGeneratingReview(false);
			},
		}),
	);

	return (
		<button
			type="button"
			onClick={() =>
				generateReviewMutation.mutate({
					titleSlug,
					chapterSlug,
				})
			}
			disabled={isGeneratingReview}
			className="px-6 py-3 bg-sage-dark hover:bg-sage text-white rounded-lg font-semibold disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
		>
			{isGeneratingReview ? (
				<>
					<svg className="animate-spin h-5 w-5" fill="none" viewBox="0 0 24 24">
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
							d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
						/>
					</svg>
					Generating Review...
				</>
			) : (
				<>
					Start Chapter Review
					<svg className="w-5 h-5 fill-none" viewBox="0 0 25 26">
						<title>Arrow right</title>
						<path
							d="M14.1128 6.30966L20.5311 13.5381M20.5311 13.5381L13.6242 20.3011M20.5311 13.5381L4.54086 12.9797"
							stroke="white"
							strokeWidth="2"
							strokeLinecap="round"
							strokeLinejoin="round"
						/>
					</svg>
				</>
			)}
		</button>
	);
};

function RouteComponent() {
	const trpc = useTRPC();
	const [showPaywall, setShowPaywall] = useState(false);
	const [streamingFeedback, setStreamingFeedback] = useState("");
	const [feedbackComplete, setFeedbackComplete] = useState(true);

	const { slug } = Route.useParams();
	const query = useQuery(trpc.titles.progress.queryOptions({ slug }));
	const knowledgeGap =
		query.data?.common?.lastActivity.knowledgeGap ?? streamingFeedback;

	const hasKnowledgeGap =
		knowledgeGap.length > 0 ||
		streamingFeedback.length > 0 ||
		!feedbackComplete;

	const chapterFeedbackId = query.data?.common?.lastActivity.chapterId;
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

	// this page should show what you just completed, explain your evaluation changed, and suggest next steps
	function getJustCompletedDescription() {
		if (!data?.common) return null;
		if (data.common.lastActivity.loId)
			return (
				<div>
					Now we've identified your knowledge gaps on the{" "}
					{data.common.lastActivity.loName} learning objective.
				</div>
			);
		return (
			<div>
				That was a useful review of the {data.common.lastActivity.chapterName}{" "}
				chapter.
			</div>
		);
	}
	function getNextStepsDescription() {
		if (!data) return null;
		if (data.status === "suggest-lo") {
			return (
				<div>
					Based on your performance, we suggest you work on the {data.loName}{" "}
					learning objective next.
					<div className="mt-2">
						<LOLink
							titleSlug={slug}
							chapterSlug={data.chapterSlug}
							loSlug={data.loSlug}
							hasAccess={data.hasAccess}
							onShowPaywall={() => setShowPaywall(true)}
						/>
					</div>
				</div>
			);
		}
		if (data.status === "needs-review") {
			return (
				<div>
					To solidify your understanding, we recommend taking a chapter review
					quiz next.
					<div className="mt-2">
						<ChapterReviewButton
							titleSlug={slug}
							chapterSlug={data.common.lastActivity.chapterSlug}
						/>
					</div>
					<div className="mt-2">
						<ReviewFlashcardsButton
							titleSlug={slug}
							chapterSlug={data.common.lastActivity.chapterSlug}
						/>
					</div>
				</div>
			);
		}
		if (data.status === "all-done") {
			return (
				<div>
					Congratulations on completing all chapters in this certification!
					You're ready to pass the certification exam. Check out some flashcards
					to keep your knowledge fresh until then.
				</div>
			);
		}
		console.error("Unexpected next steps description:", data);
		return <div>Keep up the great work!</div>;
	}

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
								price: data.common.titlePrice,
							}
						: undefined
				}
			/>

			<div className="max-w-3xl mx-auto rounded-4xl mb-6">
				<div className="rounded-3xl bg-white p-6 shadow-md">
					{/* what you just completed */}
					<div className="text-2xl font-bold mb-3">🎉 Lesson finished!</div>

					{hasKnowledgeGap && (
						<div>
							<h2 className="text-lg font-medium mb-2">
								Here's your knowledge gap:
							</h2>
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
					)}
					{!hasKnowledgeGap && (
						<div>
							<h2 className="text-lg font-medium mb-2">Great job!</h2>
							<p>You have a solid understanding of the material.</p>
						</div>
					)}

					<div className="my-4 h-0.5 rounded-full bg-gray-400" />
					{/* how your status changed */}
					<h2 className="text-lg font-medium mb-2">What we learned:</h2>
					{getJustCompletedDescription()}

					<div className="my-4 h-0.5 rounded-full bg-gray-400" />
					<h2 className="text-lg font-medium mt-6 mb-2">Next steps:</h2>
					{getNextStepsDescription()}
				</div>
			</div>
		</Layout>
	);
}
