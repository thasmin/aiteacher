import { useQuery, useQueryClient } from "@tanstack/react-query";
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
	const queryClient = useQueryClient();
	const trpc = useTRPC();
	const router = useRouter();
	const [isNavigating, setIsNavigating] = useState(false);

	const handleClick = async () => {
		setIsNavigating(true);
		try {
			// Check status and queue job if needed
			await queryClient.fetchQuery(
				trpc.chapters.checkChapterReviewStatus.queryOptions({
					titleSlug,
					chapterSlug,
				}),
			);
			// Navigate immediately - the review page will handle loading
			router.navigate({
				to: "/certification/$titleSlug/chapter/$chapterSlug/review",
				params: { titleSlug, chapterSlug },
			});
		} catch (error) {
			console.error("Error checking chapter review status:", error);
			setIsNavigating(false);
		}
	};

	return (
		<button
			type="button"
			onClick={handleClick}
			disabled={isNavigating}
			className="px-6 py-3 bg-sage-dark hover:bg-sage text-white rounded-lg font-semibold disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
		>
			{isNavigating ? (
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
					Loading...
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
		if (
			data.common.lastActivity.loId &&
			data.common.lastActivity.numIncorrect === 0
		) {
			return (
				<div>
					You already know <b>quite a lot</b> about{" "}
					{data.common.lastActivity.loName}. <b>Wonderful!</b>
				</div>
			);
		}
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
				<>
					{data.chapterSlug !== data.common?.lastActivity.chapterSlug && (
						<p className="mb-4">
							<b>Congratulations</b> on completing the chapter! You've covered
							all the material you need for the exam. Next, learn about{" "}
							<b>{data.chapterName}</b> and start with the <b>{data.loName}</b>{" "}
							learning objective.
						</p>
					)}
					{data.chapterSlug === data.common?.lastActivity.chapterSlug && (
						<p className="mb-4">
							Next up, learn about <strong>{data.loName}</strong>.
						</p>
					)}
					<div className="flex flex-col sm:flex-row gap-3">
						<LOLink
							titleSlug={slug}
							chapterSlug={data.chapterSlug}
							loSlug={data.loSlug}
							hasAccess={data.hasAccess}
							onShowPaywall={() => setShowPaywall(true)}
							className="inline-flex items-center gap-2 px-6 py-3 bg-sky-dark hover:bg-sky text-white rounded-lg font-semibold transition-all hover:scale-105"
						>
							Continue Learning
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
						</LOLink>
						{data.common &&
							data.chapterSlug !== data.common?.lastActivity.chapterSlug && (
								<ReviewFlashcardsButton
									titleSlug={slug}
									chapterSlug={data.common.lastActivity.chapterSlug}
								/>
							)}
					</div>
				</>
			);
		}
		if (data.status === "needs-review") {
			return (
				<>
					<p className="mb-4">
						We recommend a personalized review of this chapter to go over
						concepts you didn't get right the last time.
					</p>
					<div className="flex flex-col sm:flex-row gap-3">
						<ChapterReviewButton
							titleSlug={slug}
							chapterSlug={data.common.lastActivity.chapterSlug}
						/>
						<ReviewFlashcardsButton
							titleSlug={slug}
							chapterSlug={data.common.lastActivity.chapterSlug}
						/>
					</div>
				</>
			);
		}
		if (data.status === "all-done") {
			return (
				<div className="text-center py-4">
					<div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-golden-light mb-4">
						<svg
							className="w-10 h-10 text-golden"
							fill="none"
							viewBox="0 0 24 24"
							stroke="currentColor"
						>
							<title>Trophy</title>
							<path
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeWidth={2}
								d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z"
							/>
						</svg>
					</div>
					<p className="text-lg font-semibold mb-2">
						Congratulations on completing all chapters!
					</p>
					<p className="text-gray-600">
						You're ready to pass the certification exam. Keep reviewing
						flashcards to stay sharp!
					</p>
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
								currency: data.common.titleCurrency,
							}
						: undefined
				}
			/>

			<div className="h-full flex flex-col gap-6 rounded-3xl border border-[#EAEAEA] bg-white shadow-slight">
				<div className="mx-auto mb-6 space-y-6 md:space-y-10">
					{/* Celebration Header */}
					<div className="mt-6 flex flex-col items-center">
						<div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-mint/30 mb-4">
							<svg
								className="w-10 h-10 text-sage-dark"
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
							>
								<title>Checkmark</title>
								<path
									strokeLinecap="round"
									strokeLinejoin="round"
									strokeWidth={2}
									d="M5 13l4 4L19 7"
								/>
							</svg>
						</div>
						<h1 className="text-3xl font-bold text-gray-900 mb-2">
							Lesson Complete!
						</h1>
						<p className="text-gray-600">
							{data.common?.lastActivity.loName
								? `You've finished the ${data.common.lastActivity.loName} learning objective`
								: `You've completed a ${data.common?.lastActivity.chapterName} review`}
						</p>
					</div>

					<div className="h-px bg-[#EAEAEA]" />

					{/* Performance Feedback */}
					<div className="flex items-start gap-4 mx-2 sm:mx-6">
						<div
							className={`flex-shrink-0 w-12 h-12 rounded-full flex items-center justify-center ${
								hasKnowledgeGap ? "bg-golden-light" : "bg-sky-light"
							}`}
						>
							{hasKnowledgeGap ? (
								<svg
									className="w-7 h-7 text-apricot"
									fill="none"
									viewBox="0 0 24 24"
									stroke="currentColor"
								>
									<title>Lightbulb</title>
									<path
										strokeLinecap="round"
										strokeLinejoin="round"
										strokeWidth={2}
										d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"
									/>
								</svg>
							) : (
								<svg
									className="w-7 h-7 text-sky-dark"
									fill="none"
									viewBox="0 0 24 24"
									stroke="currentColor"
								>
									<title>Trophy</title>
									<path
										strokeLinecap="round"
										strokeLinejoin="round"
										strokeWidth={2}
										d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z"
									/>
								</svg>
							)}
						</div>
						<div className="flex-1">
							{hasKnowledgeGap ? (
								<>
									<h2 className="text-xl font-semibold text-gray-900 mb-3">
										Knowledge Gap Identified
									</h2>
									<div className="prose prose-sm max-w-none text-gray-700 leading-relaxed">
										{knowledgeGap}
									</div>
									{!feedbackComplete && (
										<div className="flex items-center gap-2 mt-3 text-apricot">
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
													d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
												/>
											</svg>
											<span className="text-sm font-medium">
												Analyzing your performance...
											</span>
										</div>
									)}
								</>
							) : (
								<>
									<h2 className="text-xl font-semibold text-gray-900 mb-2">
										Excellent Work!
									</h2>
									<p className="text-gray-700">
										You demonstrated a solid understanding of the material. Keep
										up the great work!
									</p>
								</>
							)}
						</div>
					</div>

					<div className="h-px bg-[#EAEAEA]" />

					{/* What We Learned */}
					<div className="flex items-start gap-4 mx-2 sm:mx-6">
						<div className="flex-shrink-0 w-12 h-12 rounded-full bg-orchid-lighter flex items-center justify-center">
							<svg
								className="w-7 h-7 text-orchid-dark"
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
							>
								<title>Book open</title>
								<path
									strokeLinecap="round"
									strokeLinejoin="round"
									strokeWidth={2}
									d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"
								/>
							</svg>
						</div>
						<div className="flex-1">
							<h2 className="text-xl font-semibold text-gray-900 mb-2">
								What We Learned
							</h2>
							<div className="text-gray-700">
								{getJustCompletedDescription()}
							</div>
						</div>
					</div>

					<div className="h-px bg-[#EAEAEA]" />

					{/* Next Steps */}
					<div className="flex items-start gap-4 mx-2 sm:mx-6">
						<div className="flex-shrink-0 w-12 h-12 rounded-full bg-sky-light flex items-center justify-center">
							<svg
								className="w-7 h-7 text-sky-dark"
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
							>
								<title>Arrow right</title>
								<path
									strokeLinecap="round"
									strokeLinejoin="round"
									strokeWidth={2}
									d="M13 7l5 5m0 0l-5 5m5-5H6"
								/>
							</svg>
						</div>
						<div className="flex-1">
							<h2 className="text-xl font-semibold text-gray-900 mb-3">
								Next Steps
							</h2>
							<div className="text-gray-700 space-y-3">
								{getNextStepsDescription()}
							</div>
						</div>
					</div>
				</div>
			</div>
		</Layout>
	);
}
