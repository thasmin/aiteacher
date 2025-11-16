import { useMutation } from "@tanstack/react-query";
import LogRocket from "logrocket";
import { useCallback } from "react";
import { useTRPC } from "../trpc/react";

type AnalyticsEventType =
	| "lesson_viewed"
	| "page_scrolled"
	| "answer_selected"
	| "question_navigated"
	| "answers_submitted"
	| "feedback_viewed"
	| "lesson_clicked"
	| "paywall_displayed"
	| "paywall_subscribe_clicked"
	| "paywall_purchase_clicked";

type AnalyticsMetadata = Record<
	string,
	string | number | boolean | null | undefined
>;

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
	 * Stable track function that can be safely used in useEffect dependencies.
	 * Sends events to both our analytics backend and LogRocket for session replay.
	 */
	const track = useCallback(
		(options: TrackEventOptions) => {
			// Send to our analytics backend
			mutation.mutate(options);

			// Also send to LogRocket so events appear in the session timeline
			try {
				LogRocket.track(options.eventType, options.metadata);
			} catch (error) {
				// Silently fail if LogRocket is not initialized or errors
				// This ensures tracking still works in dev/test environments
				console.error("LogRocket tracking error:", error);
			}
		},
		[mutation],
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
