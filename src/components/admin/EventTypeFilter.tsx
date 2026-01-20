const EVENT_TYPES = [
	{ value: "", label: "All Events" },
	{ value: "user_registered", label: "User Registered" },
	{ value: "user_login", label: "User Login" },
	{ value: "title_started", label: "Title Started" },
	{ value: "title_completed", label: "Title Completed" },
	{ value: "chapter_completed", label: "Chapter Completed" },
	{ value: "lesson_started", label: "Lesson Started" },
	{ value: "lesson_completed", label: "Lesson Completed" },
	{ value: "lesson_viewed", label: "Lesson Viewed" },
	{ value: "page_scrolled", label: "Page Scrolled" },
	{ value: "answer_selected", label: "Answer Selected" },
	{ value: "question_navigated", label: "Question Navigated" },
	{ value: "answers_submitted", label: "Answers Submitted" },
	{ value: "feedback_viewed", label: "Feedback Viewed" },
	{ value: "paywall_displayed", label: "Paywall Displayed" },
	{ value: "paywall_subscribe_clicked", label: "Subscribe Clicked" },
	{ value: "paywall_purchase_clicked", label: "Purchase Clicked" },
	{ value: "flashcards_viewed", label: "Flashcards Viewed" },
	{ value: "flashcards_reviewed", label: "Flashcards Reviewed" },
	{ value: "personalized_lesson_generated", label: "Personalized Lesson" },
] as const;

interface EventTypeFilterProps {
	value: string;
	onChange: (value: string) => void;
}

export function EventTypeFilter({ value, onChange }: EventTypeFilterProps) {
	return (
		<select
			className="border rounded px-2 py-1 text-sm"
			value={value}
			onChange={(e) => onChange(e.target.value)}
		>
			{EVENT_TYPES.map((type) => (
				<option key={type.value} value={type.value}>
					{type.label}
				</option>
			))}
		</select>
	);
}

export { EVENT_TYPES };
