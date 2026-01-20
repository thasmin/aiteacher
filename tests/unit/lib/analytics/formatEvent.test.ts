import { describe, expect, it } from "vitest";
import {
	formatEventDescription,
	getEventCategoryColor,
	getEventTypeLabel,
} from "../../../../src/lib/analytics/formatEvent";

describe("formatEventDescription", () => {
	describe("user events", () => {
		it("should format user_registered event", () => {
			const event = {
				id: 1,
				eventType: "user_registered",
				createdAt: new Date(),
				metadata: { email: "test@example.com" },
				processed: false,
			};

			const result = formatEventDescription(event);

			expect(result.description).toBe("Registered with email test@example.com");
			expect(result.category).toBe("conversion");
		});

		it("should handle missing email in user_registered", () => {
			const event = {
				id: 1,
				eventType: "user_registered",
				createdAt: new Date(),
				metadata: {},
				processed: false,
			};

			const result = formatEventDescription(event);

			expect(result.description).toBe("Registered with email unknown");
		});

		it("should format user_login event", () => {
			const event = {
				id: 1,
				eventType: "user_login",
				createdAt: new Date(),
				metadata: {},
				processed: false,
			};

			const result = formatEventDescription(event);

			expect(result.description).toBe("Logged in");
			expect(result.category).toBe("engagement");
		});
	});

	describe("title events", () => {
		it("should format title_started event", () => {
			const event = {
				id: 1,
				eventType: "title_started",
				createdAt: new Date(),
				metadata: { titleSlug: "aws-cloud-practitioner" },
				processed: false,
			};

			const result = formatEventDescription(event);

			expect(result.description).toBe("Started studying Aws Cloud Practitioner");
			expect(result.category).toBe("learning");
		});

		it("should format title_completed event", () => {
			const event = {
				id: 1,
				eventType: "title_completed",
				createdAt: new Date(),
				metadata: { titleSlug: "aws-developer" },
				processed: false,
			};

			const result = formatEventDescription(event);

			expect(result.description).toBe("Completed Aws Developer");
			expect(result.category).toBe("learning");
		});
	});

	describe("lesson events", () => {
		it("should format lesson_started event", () => {
			const event = {
				id: 1,
				eventType: "lesson_started",
				createdAt: new Date(),
				metadata: { loSlug: "iam-basics", titleSlug: "aws-security" },
				processed: false,
			};

			const result = formatEventDescription(event);

			expect(result.description).toBe("Started lesson: aws security > iam basics");
			expect(result.category).toBe("learning");
		});

		it("should format lesson_completed event", () => {
			const event = {
				id: 1,
				eventType: "lesson_completed",
				createdAt: new Date(),
				metadata: { loSlug: "ec2-instances", titleSlug: "aws-compute" },
				processed: false,
			};

			const result = formatEventDescription(event);

			expect(result.description).toBe("Completed lesson: aws compute > ec2 instances");
			expect(result.category).toBe("learning");
		});

		it("should format lesson_viewed event", () => {
			const event = {
				id: 1,
				eventType: "lesson_viewed",
				createdAt: new Date(),
				metadata: { loSlug: "s3-basics", titleSlug: "aws-storage" },
				processed: false,
			};

			const result = formatEventDescription(event);

			expect(result.description).toBe("Viewed lesson: aws storage > s3 basics");
			expect(result.category).toBe("navigation");
		});
	});

	describe("quiz events", () => {
		it("should format answers_submitted event", () => {
			const event = {
				id: 1,
				eventType: "answers_submitted",
				createdAt: new Date(),
				metadata: { answeredCount: 5, questionCount: 8 },
				processed: false,
			};

			const result = formatEventDescription(event);

			expect(result.description).toBe("Submitted 5/8 answers");
			expect(result.category).toBe("learning");
		});

		it("should handle missing counts in answers_submitted", () => {
			const event = {
				id: 1,
				eventType: "answers_submitted",
				createdAt: new Date(),
				metadata: {},
				processed: false,
			};

			const result = formatEventDescription(event);

			expect(result.description).toBe("Submitted 0/0 answers");
		});

		it("should format answer_selected event", () => {
			const event = {
				id: 1,
				eventType: "answer_selected",
				createdAt: new Date(),
				metadata: { questionNum: 3 },
				processed: false,
			};

			const result = formatEventDescription(event);

			expect(result.description).toBe("Selected answer for question 3");
			expect(result.category).toBe("learning");
		});
	});

	describe("paywall events", () => {
		it("should format paywall_displayed event with price", () => {
			const event = {
				id: 1,
				eventType: "paywall_displayed",
				createdAt: new Date(),
				metadata: { titleSlug: "aws-developer", price: 49 },
				processed: false,
			};

			const result = formatEventDescription(event);

			expect(result.description).toBe("Saw paywall for Aws Developer ($49)");
			expect(result.category).toBe("conversion");
		});

		it("should format paywall_displayed event without price", () => {
			const event = {
				id: 1,
				eventType: "paywall_displayed",
				createdAt: new Date(),
				metadata: { titleSlug: "aws-developer" },
				processed: false,
			};

			const result = formatEventDescription(event);

			expect(result.description).toBe("Saw paywall for Aws Developer");
		});

		it("should format paywall_subscribe_clicked event", () => {
			const event = {
				id: 1,
				eventType: "paywall_subscribe_clicked",
				createdAt: new Date(),
				metadata: {},
				processed: false,
			};

			const result = formatEventDescription(event);

			expect(result.description).toBe("Clicked Subscribe button");
			expect(result.category).toBe("conversion");
		});

		it("should format paywall_purchase_clicked event", () => {
			const event = {
				id: 1,
				eventType: "paywall_purchase_clicked",
				createdAt: new Date(),
				metadata: { titleSlug: "aws-solutions-architect" },
				processed: false,
			};

			const result = formatEventDescription(event);

			expect(result.description).toBe(
				"Clicked Purchase for Aws Solutions Architect",
			);
		});
	});

	describe("flashcard events", () => {
		it("should format flashcards_viewed event", () => {
			const event = {
				id: 1,
				eventType: "flashcards_viewed",
				createdAt: new Date(),
				metadata: { flashcardCount: 10 },
				processed: false,
			};

			const result = formatEventDescription(event);

			expect(result.description).toBe("Viewed 10 flashcards");
			expect(result.category).toBe("learning");
		});

		it("should format flashcards_reviewed event", () => {
			const event = {
				id: 1,
				eventType: "flashcards_reviewed",
				createdAt: new Date(),
				metadata: {},
				processed: false,
			};

			const result = formatEventDescription(event);

			expect(result.description).toBe("Reviewed flashcards");
		});
	});

	describe("other events", () => {
		it("should format page_scrolled event", () => {
			const event = {
				id: 1,
				eventType: "page_scrolled",
				createdAt: new Date(),
				metadata: { scrollPercentage: 75 },
				processed: false,
			};

			const result = formatEventDescription(event);

			expect(result.description).toBe("Scrolled to 75% of lesson");
			expect(result.category).toBe("engagement");
		});

		it("should format chapter_completed event", () => {
			const event = {
				id: 1,
				eventType: "chapter_completed",
				createdAt: new Date(),
				metadata: { chapterName: "Introduction to AWS" },
				processed: false,
			};

			const result = formatEventDescription(event);

			expect(result.description).toBe(
				"Completed chapter: Introduction to AWS",
			);
		});

		it("should format unknown event type", () => {
			const event = {
				id: 1,
				eventType: "custom_unknown_event",
				createdAt: new Date(),
				metadata: {},
				processed: false,
			};

			const result = formatEventDescription(event);

			expect(result.description).toBe("custom unknown event");
			expect(result.category).toBe("engagement");
		});
	});
});

describe("getEventCategoryColor", () => {
	it("should return blue for learning category", () => {
		expect(getEventCategoryColor("learning")).toBe("bg-blue-100 text-blue-800");
	});

	it("should return green for conversion category", () => {
		expect(getEventCategoryColor("conversion")).toBe(
			"bg-green-100 text-green-800",
		);
	});

	it("should return gray for navigation category", () => {
		expect(getEventCategoryColor("navigation")).toBe(
			"bg-gray-100 text-gray-800",
		);
	});

	it("should return purple for engagement category", () => {
		expect(getEventCategoryColor("engagement")).toBe(
			"bg-purple-100 text-purple-800",
		);
	});
});

describe("getEventTypeLabel", () => {
	it("should convert snake_case to title case", () => {
		expect(getEventTypeLabel("lesson_viewed")).toBe("Lesson Viewed");
		expect(getEventTypeLabel("user_registered")).toBe("User Registered");
		expect(getEventTypeLabel("paywall_subscribe_clicked")).toBe(
			"Paywall Subscribe Clicked",
		);
	});

	it("should handle single word events", () => {
		expect(getEventTypeLabel("login")).toBe("Login");
	});
});
