import { useEffect } from "react";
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
	 * Minimum scroll percentage to trigger tracking (0-100)
	 * @default 25
	 */
	threshold?: number;
	/**
	 * Debounce delay in milliseconds
	 * @default 1000
	 */
	debounceMs?: number;
}

/**
 * Hook for tracking page scroll events with configurable options.
 *
 * @param options Configuration options for scroll tracking
 *
 * @example
 * ```tsx
 * // Basic usage
 * useScrollTracking({
 *   metadata: { page: 'index' }
 * });
 *
 * // With custom threshold
 * useScrollTracking({
 *   metadata: { titleSlug: 'aws-basics' },
 *   threshold: 50, // Track after 50% scroll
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
	const {
		metadata = {},
		enabled = true,
		threshold = 25,
		debounceMs = 1000,
	} = options;

	const analytics = useAnalyticsEvent();

	useEffect(() => {
		if (!enabled) return;

		let scrollTimeout: NodeJS.Timeout;
		let hasTracked = false; // Track only once per page load

		const handleScroll = () => {
			clearTimeout(scrollTimeout);
			scrollTimeout = setTimeout(() => {
				if (hasTracked) return; // Already tracked this session

				const scrollPercentage =
					(window.scrollY /
						(document.documentElement.scrollHeight - window.innerHeight)) *
					100;

				if (scrollPercentage >= threshold) {
					hasTracked = true;
					analytics.track({
						eventType: "lesson_scrolled",
						metadata: {
							...metadata,
							scrollPercentage: Math.round(scrollPercentage),
						},
					});
				}
			}, debounceMs);
		};

		window.addEventListener("scroll", handleScroll);
		return () => {
			window.removeEventListener("scroll", handleScroll);
			clearTimeout(scrollTimeout);
		};
	}, [enabled, threshold, debounceMs, metadata, analytics.track]);
}
