/**
 * Hook to determine if the free banner should be shown
 * Shows banner when:
 * - User is on chapter 1
 * - User has not purchased the title
 * - User does not have a subscription
 */
export function useShowFreeBanner(data?: {
	chapterNum: number | undefined;
	hasPurchase: boolean | undefined;
	hasSubscription: boolean | undefined;
}): boolean {
	if (!data) return false;
	const { chapterNum, hasPurchase, hasSubscription } = data;
	if (
		chapterNum === undefined ||
		hasPurchase === undefined ||
		hasSubscription === undefined
	) {
		return false;
	}

	return chapterNum === 1 && !hasPurchase && !hasSubscription;
}
