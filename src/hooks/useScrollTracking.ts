import { useRouter } from "@tanstack/react-router";
import { useEffect, useEffectEvent } from "react";
import { useAnalyticsEvent } from "./useAnalyticsEvent";

interface UseScrollTrackingOptions {
	/**
	 * Additional metadata to include with scroll events
	 */
	metadata?: Record<string, string | number | boolean | null | undefined>;
	/**
	 * Whether to enable scroll tracking
	 * @default true
	 */
	enabled?: boolean;
	/**
	 * Debounce delay in milliseconds
	 * @default 1000
	 */
	debounceMs?: number;
}

/**
 * Hook for tracking page scroll events at 25% intervals (25%, 50%, 75%, 100%).
 * Each milestone is tracked only once per page load.
 *
 * @param options Configuration options for scroll tracking
 *
 * @example
 * ```tsx
 * // Basic usage - tracks at 25%, 50%, 75%, 100%
 * useScrollTracking({
 *   metadata: { page: 'index' }
 * });
 *
 * // With custom debounce
 * useScrollTracking({
 *   metadata: { titleSlug: 'aws-basics' },
 *   debounceMs: 2000 // Wait 2 seconds
 * });
 *
 * // Conditional tracking
 * useScrollTracking({
 *   metadata: { page: 'lesson' },
 *   enabled: currentCardIndex === 0 // Only track on first card
 * });
 * ```
 */
export function useScrollTracking(options: UseScrollTrackingOptions = {}) {
	const router = useRouter();
	const { metadata = {}, enabled = true, debounceMs = 1000 } = options;

	const analytics = useAnalyticsEvent();
	const trackAnalytics = useEffectEvent((scrollPercentage: number) => {
		analytics.track({
			eventType: "page_scrolled",
			metadata: {
				...metadata,
				page: router.state.location.pathname,
				scrollPercentage: Math.round(scrollPercentage),
			},
		});
	});

	useEffect(() => {
		if (!enabled) return;

		let scrollTimeout: NodeJS.Timeout;
		const trackedMilestones = new Set<number>(); // Track which milestones have been hit
		const milestones = [25, 50, 75, 100];

		const handleScroll = () => {
			clearTimeout(scrollTimeout);
			scrollTimeout = setTimeout(() => {
				const scrollableHeight =
					document.documentElement.scrollHeight - window.innerHeight;
				if (scrollableHeight <= 0) return;
				const scrollPercentage = (window.scrollY / scrollableHeight) * 100;

				// Track all new milestones that have been reached
				for (const milestone of milestones) {
					if (
						scrollPercentage >= milestone &&
						!trackedMilestones.has(milestone)
					) {
						trackedMilestones.add(milestone);
						trackAnalytics(milestone);
					}
				}
			}, debounceMs);
		};

		window.addEventListener("scroll", handleScroll);
		return () => {
			window.removeEventListener("scroll", handleScroll);
			clearTimeout(scrollTimeout);
		};
	}, [enabled, debounceMs]);
}
