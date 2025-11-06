import { useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import * as z from "zod/v4";
import LessonQuizPage from "../../components/LessonQuizPage";
import { useTRPC } from "../../trpc/react";

export const Route = createFileRoute(
	"/certification/$titleSlug/chapter/$chapterSlug_/review",
)({
	component: RouteComponent,
	params: z.object({
		titleSlug: z.string(),
		chapterSlug: z.string(),
	}),
	loader: async ({
		context: { queryClient, trpc, session },
		params: { titleSlug, chapterSlug },
		location,
	}) => {
		if (!session)
			throw redirect({ to: "/login", search: { back: location.pathname } });

		// Check status first
		const status = await queryClient.fetchQuery(
			trpc.chapters.checkChapterReviewStatus.queryOptions({
				titleSlug,
				chapterSlug,
			}),
		);

		// If ready, pre-load the review questions
		if (status.status === "ready") {
			await queryClient.ensureQueryData(
				trpc.chapters.getReviewQuestions.queryOptions(
					{ titleSlug, chapterSlug },
					{ staleTime: 0 },
				),
			);
		}
	},
});

function RouteComponent() {
	const { titleSlug, chapterSlug } = Route.useParams();
	const trpc = useTRPC();
	const [isProcessing, setIsProcessing] = useState(false);

	// Check status
	const statusQuery = useQuery(
		trpc.chapters.checkChapterReviewStatus.queryOptions(
			{ titleSlug, chapterSlug },
			{
				refetchInterval: (query) => {
					const data = query.state.data;
					// Poll every 2 seconds if processing
					return data?.status === "processing" ? 2000 : false;
				},
			},
		),
	);

	// Try to get review questions
	const reviewQuery = useQuery(
		trpc.chapters.getReviewQuestions.queryOptions(
			{ titleSlug, chapterSlug },
			{
				enabled: statusQuery.data?.status === "ready",
				retry: false,
			},
		),
	);

	useEffect(() => {
		if (statusQuery.data?.status === "processing") {
			setIsProcessing(true);
		} else if (statusQuery.data?.status === "ready" && isProcessing) {
			// Refresh the review query when ready
			reviewQuery.refetch();
			setIsProcessing(false);
		}
	}, [statusQuery.data?.status, isProcessing, reviewQuery]);

	// Show loading screen while processing
	if (statusQuery.data?.status === "processing" || !reviewQuery.data) {
		return (
			<div className="min-h-screen bg-gradient-to-b from-sage/20 to-white flex items-center justify-center p-4">
				<div className="bg-white rounded-2xl shadow-lg p-8 max-w-md w-full text-center">
					<div className="mb-6">
						<svg
							className="animate-spin h-16 w-16 mx-auto text-sage-dark"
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
					</div>
					<h2 className="text-2xl font-bold text-gray-900 mb-3">
						Generating Your Chapter Review
					</h2>
					<p className="text-gray-600 mb-4">
						We're creating a personalized review lesson based on your learning
						objectives and knowledge gaps. This may take a minute...
					</p>
					<div className="bg-sage/10 rounded-lg p-4 text-sm text-gray-700">
						<p>
							Your review will include a custom lesson and questions tailored to
							help you master this chapter.
						</p>
					</div>
				</div>
			</div>
		);
	}

	// Show error state if not ready and not processing
	if (statusQuery.data?.status === "not-ready") {
		return (
			<div className="min-h-screen bg-gradient-to-b from-sage/20 to-white flex items-center justify-center p-4">
				<div className="bg-white rounded-2xl shadow-lg p-8 max-w-md w-full text-center">
					<h2 className="text-2xl font-bold text-gray-900 mb-3">
						Chapter Review Not Available
					</h2>
					<p className="text-gray-600">
						Please complete all learning objectives in this chapter before
						accessing the chapter review.
					</p>
				</div>
			</div>
		);
	}

	return (
		<LessonQuizPage
			mode="review"
			titleSlug={titleSlug}
			chapterSlug={chapterSlug}
		/>
	);
}
