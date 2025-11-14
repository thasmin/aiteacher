import { useMutation } from "@tanstack/react-query";
import { useCallback } from "react";
import { useTRPC } from "../trpc/react";

type AnalyticsEventType =
	| "lesson_viewed"
	| "lesson_scrolled"
	| "answer_selected"
	| "question_navigated"
	| "answers_submitted"
	| "feedback_viewed"
	| "paywall_displayed"
	| "paywall_subscribe_clicked"
	| "paywall_purchase_clicked";

type AnalyticsMetadata = Record<string, unknown>;

interface TrackEventOptions {
	eventType: AnalyticsEventType;
	metadata?: AnalyticsMetadata;
}

/**
 * Hook for tracking analytics events in the UI.
 *
 * @returns An object with a stable `track` function to send analytics events
 *
 * @example
 * ```tsx
 * const analytics = useAnalyticsEvent();
 *
 * // Track an event
 * analytics.track({
 *   eventType: "lesson_viewed",
 *   metadata: {
 *     titleSlug: "aws-certified-developer",
 *     chapterSlug: "iam-basics",
 *     loSlug: "users-and-groups"
 *   }
 * });
 * ```
 */
export function useAnalyticsEvent() {
	const trpc = useTRPC();
	const mutation = useMutation(trpc.analytics.trackEvent.mutationOptions());

	/**
	 * Stable track function that can be safely used in useEffect dependencies
	 */
	const track = useCallback(
		(options: TrackEventOptions) => {
			mutation.mutate(options);
		},
		[mutation.mutate],
	);

	return {
		/**
		 * Track an analytics event
		 * @param options The event type and metadata
		 */
		track,
		/**
		 * The underlying mutation state (isLoading, isError, etc.)
		 */
		mutation,
	};
}
