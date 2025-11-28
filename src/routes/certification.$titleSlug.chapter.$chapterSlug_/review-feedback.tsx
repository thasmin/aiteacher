import Bugsnag from "@bugsnag/js";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useSubscription } from "@trpc/tanstack-react-query";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import * as z from "zod/v4";
import Layout from "../../components/Layout";
import LoadingModal from "../../components/LoadingModal";
import { useAnalyticsEvent } from "../../hooks/useAnalyticsEvent";
import type { StreamedAnswer } from "../../trpc/los";
import { useTRPC } from "../../trpc/react";

export const Route = createFileRoute(
	"/certification/$titleSlug/chapter/$chapterSlug_/review-feedback",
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
		await queryClient.ensureQueryData(
			trpc.chapters.getReviewFeedback.queryOptions({ titleSlug, chapterSlug }),
		);
		return { session, titleSlug, chapterSlug };
	},
});

function RouteComponent() {
	const trpc = useTRPC();
	const { titleSlug, chapterSlug } = Route.useParams();

	const feedbackQuery = useQuery(
		trpc.chapters.getReviewFeedback.queryOptions({ titleSlug, chapterSlug }),
	);

	// Analytics tracking
	const analytics = useAnalyticsEvent();

	const [answers, setAnswers] = useState<StreamedAnswer[]>([]);
	useSubscription({
		...trpc.los.feedbackSubscription.subscriptionOptions(
			{ evalId: feedbackQuery.data?.evalId ?? -1 },
			{
				onData: (data: StreamedAnswer) => {
					if (!data) return;
					setAnswers((prev) => {
						const existing = prev.find((p) => p.questionId === data.questionId);
						return [
							...prev.filter((p) => p.questionId !== data.questionId),
							{ ...existing, ...data },
						];
					});
				},
				onError: (error) => Bugsnag.notify(error.message),
			},
		),
		enabled: !!feedbackQuery.data?.evalId,
	});

	// Explanation state
	const [activeExplanationId, setActiveExplanationId] = useState<number | null>(null);
	const [explanations, setExplanations] = useState<Map<number, { text: string; isComplete: boolean }>>(new Map());
	const requestExplanationMutation = trpc.los.requestExplanation.useMutation();

	const handleExplainMore = async (answerId: number) => {
		setActiveExplanationId(answerId);
		try {
			await requestExplanationMutation.mutateAsync({ answerId });
		} catch (error) {
			Bugsnag.notify(error as Error);
			setActiveExplanationId(null);
		}
	};

	// Subscribe to explanation updates for the active explanation
	useSubscription({
		...trpc.los.explanationSubscription.subscriptionOptions(
			{ answerId: activeExplanationId ?? -1 },
			{
				onData: (data) => {
					if (!data) return;
					setExplanations((prev) => {
						const next = new Map(prev);
						next.set(data.answerId, {
							text: data.explanation,
							isComplete: data.isComplete,
						});
						return next;
					});
					if (data.isComplete) {
						setActiveExplanationId(null);
					}
				},
				onError: (error) => Bugsnag.notify(error.message),
			},
		),
		enabled: activeExplanationId !== null,
	});

	// Track feedback viewing (only once when data first loads)
	const trackFeedbackViewed = useEffectEvent(() => {
		if (feedbackQuery.data) {
			analytics.track({
				eventType: "feedback_viewed",
				metadata: {
					titleSlug,
					chapterSlug,
					isReview: true,
					evalId: feedbackQuery.data.evalId,
					questionCount: feedbackQuery.data.questions.length,
				},
			});
		}
	});

	const hasTrackedFeedbackRef = useRef(false);
	useEffect(() => {
		if (feedbackQuery.data && !hasTrackedFeedbackRef.current) {
			hasTrackedFeedbackRef.current = true;
			trackFeedbackViewed();
		}
	}, [feedbackQuery.data]);

	if (!feedbackQuery.data)
		return (
			<Layout>
				<LoadingModal show={true} />
			</Layout>
		);

	const review = feedbackQuery.data;
	const questions = review.questions.map((q) => ({
		...q,
		...answers.find((a) => a.questionId === q.id),
	}));

	return (
		<Layout
			title={
				<div className="text-center">
					Chapter {review.chapter.num}
					<span className="inline-block w-2 md:w-4" />
					<span className="font-semibold">{review.chapter.name} Review</span>
				</div>
			}
		>
			<div className="rounded-3xl p-8 bg-white flex flex-col gap-6 border border-[#EAEAEA] shadow-slight">
				<div className="text-3xl">Chapter Review: {review.chapter.name}</div>
				{review.knowledgeGap && (
					<div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
						<div className="text-sm font-semibold text-blue-900 mb-2">
							Overall Knowledge Gap
						</div>
						<div className="text-lg text-blue-800 leading-relaxed">
							{review.knowledgeGap}
						</div>
					</div>
				)}
			</div>

			<ol className="flex flex-col gap-4 mt-4">
				{questions.map((q, index) => (
					<li
						key={q.id}
						className="rounded-3xl p-8 bg-white flex flex-col gap-4 items-start border border-[#EAEAEA] shadow-slight"
					>
						<h3 className="bg-black rounded-lg text-white font-semibold px-2.5 py-1.5 text-sm">
							QUESTION {index + 1}
						</h3>
						<div className="text-xl font-semibold">{q.text}</div>
						<div className="text-sm font-semibold">You answered</div>
						<div className="text-xl p-4 rounded-3xl bg-[#FAFAFA]">
							{q.answerText}
						</div>
						{q.type === "multiple_choice" && q.isCorrect && (
							<div className="bg-[#F4FEF5] rounded-lg px-2.5 py-1.5 text-[#2EC442] flex gap-2 items-center">
								<svg width="20" height="20" viewBox="0 0 20 20" fill="none">
									<g>
										<circle
											cx="10"
											cy="10"
											r="9"
											stroke="#2EC442"
											strokeWidth="1.66"
										/>
										<path
											d="M13.25 7.6L8.8 12L6.5 9.85"
											stroke="#2EC442"
											strokeWidth="1.66"
											strokeLinecap="round"
											strokeLinejoin="round"
										/>
									</g>
								</svg>
								<div className="text-sm font-semibold">Correct!</div>
							</div>
						)}
						{q.type === "multiple_choice" && !q.isCorrect && (
							<>
								<div className="bg-[#FEF5F4] rounded-lg px-2.5 py-1.5 text-[#C4422E] flex gap-2 items-center">
									<svg width="20" height="20" viewBox="0 0 20 20" fill="none">
										<g>
											<circle
												cx="10"
												cy="10"
												r="9"
												stroke="#C4422E"
												strokeWidth="1.66"
											/>
											<path
												d="M13.25 7.6L8.8 12L6.5 9.85"
												stroke="#C4422E"
												strokeWidth="1.66"
												strokeLinecap="round"
												strokeLinejoin="round"
											/>
										</g>
									</svg>
									<div className="text-sm font-semibold">Incorrect!</div>
								</div>
								<div className="text-sm font-semibold">
									The correct answer is
								</div>
								{q.options !== null && q.correctOption !== null ? (
									<div className="text-xl p-4 rounded-3xl bg-[#FAFAFA]">
										{q.options[q.correctOption]}
									</div>
								) : null}
								<div>
									<div className="text-sm font-semibold">Because</div>
									<div className="text-xl p-4 rounded-3xl bg-[#FAFAFA]">
										{!q.isComplete && (
											<div className="w-8 h-8 border-2 border-gray-300 border-t-blue-600 rounded-full animate-spin" />
										)}
										{q.feedback}
									</div>
								</div>

								{/* Explain More button and explanation */}
								{q.id && !explanations.has(q.id) && activeExplanationId !== q.id && (
									<button
										type="button"
										onClick={() => handleExplainMore(q.id)}
										className="px-4 py-2 bg-[#009AFF] text-white rounded-full text-sm font-semibold hover:bg-[#0088dd] transition-colors"
									>
										Explain More
									</button>
								)}

								{q.id && (explanations.has(q.id) || activeExplanationId === q.id) && (
									<div className="w-full">
										<div className="text-sm font-semibold mb-2">Detailed Explanation</div>
										<div className="text-xl p-4 rounded-3xl bg-[#F0F8FF] border border-[#009AFF]">
											{activeExplanationId === q.id && !explanations.get(q.id)?.isComplete && (
												<div className="w-8 h-8 border-2 border-gray-300 border-t-blue-600 rounded-full animate-spin mb-2" />
											)}
											<div className="whitespace-pre-wrap">
												{explanations.get(q.id)?.text || ""}
											</div>
										</div>
									</div>
								)}
							</>
						)}
					</li>
				))}
			</ol>

			<div className="flex justify-end mt-4">
				<Link
					className="flex items-center gap-1 px-8 py-3 bg-[#009AFF] rounded-full text-white text-sm"
					to="/certification/$slug/progress"
					params={{ slug: titleSlug }}
				>
					Next Up
					<svg width="16" height="17" viewBox="0 0 16 17" fill="none">
						<path
							d="M6.67 5.16L10 8.5L6.67 11.83"
							stroke="white"
							strokeWidth="1.33"
							strokeLinecap="round"
							strokeLinejoin="round"
						/>
					</svg>
				</Link>
			</div>
		</Layout>
	);
}
