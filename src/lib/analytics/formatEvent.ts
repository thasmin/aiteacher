interface AnalyticsEvent {
	id: number;
	eventType: string;
	createdAt: Date;
	metadata: Record<string, unknown>;
	processed: boolean;
}

interface FormattedEvent {
	description: string;
	icon: string;
	category: "engagement" | "learning" | "conversion" | "navigation";
}

export function formatEventDescription(event: AnalyticsEvent): FormattedEvent {
	const metadata = event.metadata || {};

	switch (event.eventType) {
		case "user_registered":
			return {
				description: `Registered with email ${metadata.email || "unknown"}`,
				icon: "user-plus",
				category: "conversion",
			};

		case "user_login":
			return {
				description: "Logged in",
				icon: "log-in",
				category: "engagement",
			};

		case "title_started":
			return {
				description: `Started studying ${formatTitleName(metadata.titleSlug)}`,
				icon: "book-open",
				category: "learning",
			};

		case "title_completed":
			return {
				description: `Completed ${formatTitleName(metadata.titleSlug)}`,
				icon: "award",
				category: "learning",
			};

		case "chapter_completed":
			return {
				description: `Completed chapter: ${metadata.chapterName || metadata.chapterId || "unknown"}`,
				icon: "check-circle",
				category: "learning",
			};

		case "lesson_started":
			return {
				description: `Started lesson: ${formatLoName(metadata.loSlug, metadata.titleSlug)}`,
				icon: "play-circle",
				category: "learning",
			};

		case "lesson_completed":
			return {
				description: `Completed lesson: ${formatLoName(metadata.loSlug, metadata.titleSlug)}`,
				icon: "check-circle",
				category: "learning",
			};

		case "lesson_viewed":
			return {
				description: `Viewed lesson: ${formatLoName(metadata.loSlug, metadata.titleSlug)}`,
				icon: "eye",
				category: "navigation",
			};

		case "page_scrolled":
			return {
				description: `Scrolled to ${metadata.scrollPercentage || 0}% of lesson`,
				icon: "scroll",
				category: "engagement",
			};

		case "answer_selected":
			return {
				description: `Selected answer for question ${metadata.questionNum || "unknown"}`,
				icon: "check",
				category: "learning",
			};

		case "question_navigated":
			return {
				description: `Navigated to question ${metadata.questionNum || "unknown"}`,
				icon: "arrow-right",
				category: "navigation",
			};

		case "answers_submitted": {
			const answered = metadata.answeredCount ?? 0;
			const total = metadata.questionCount ?? 0;
			return {
				description: `Submitted ${answered}/${total} answers`,
				icon: "send",
				category: "learning",
			};
		}

		case "feedback_viewed":
			return {
				description: "Viewed answer feedback",
				icon: "message-circle",
				category: "engagement",
			};

		case "paywall_displayed": {
			const price = metadata.price ? `$${metadata.price}` : "";
			return {
				description: `Saw paywall for ${formatTitleName(metadata.titleSlug)}${price ? ` (${price})` : ""}`,
				icon: "lock",
				category: "conversion",
			};
		}

		case "paywall_subscribe_clicked":
			return {
				description: "Clicked Subscribe button",
				icon: "credit-card",
				category: "conversion",
			};

		case "paywall_purchase_clicked":
			return {
				description: `Clicked Purchase for ${formatTitleName(metadata.titleSlug)}`,
				icon: "shopping-cart",
				category: "conversion",
			};

		case "flashcards_viewed":
			return {
				description: `Viewed ${metadata.flashcardCount || "some"} flashcards`,
				icon: "layers",
				category: "learning",
			};

		case "flashcards_reviewed":
			return {
				description: "Reviewed flashcards",
				icon: "rotate-ccw",
				category: "learning",
			};

		case "personalized_lesson_generated":
			return {
				description: "Generated personalized lesson",
				icon: "sparkles",
				category: "learning",
			};

		default:
			return {
				description: event.eventType.replace(/_/g, " "),
				icon: "activity",
				category: "engagement",
			};
	}
}

function formatTitleName(slug: unknown): string {
	if (!slug || typeof slug !== "string") return "unknown course";
	return slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatLoName(loSlug: unknown, titleSlug: unknown): string {
	const lo =
		loSlug && typeof loSlug === "string" ? loSlug.replace(/-/g, " ") : "";
	const title =
		titleSlug && typeof titleSlug === "string"
			? titleSlug.replace(/-/g, " ")
			: "";
	if (lo && title) {
		return `${title} > ${lo}`;
	}
	return lo || title || "unknown lesson";
}

export function getEventCategoryColor(
	category: FormattedEvent["category"],
): string {
	switch (category) {
		case "learning":
			return "bg-blue-100 text-blue-800";
		case "conversion":
			return "bg-green-100 text-green-800";
		case "navigation":
			return "bg-gray-100 text-gray-800";
		case "engagement":
		default:
			return "bg-purple-100 text-purple-800";
	}
}

export function getEventTypeLabel(eventType: string): string {
	return eventType.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export type { AnalyticsEvent, FormattedEvent };
