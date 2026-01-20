import { describe, expect, it } from "vitest";
import {
	formatDuration,
	groupEventsIntoSessions,
} from "../../../../src/lib/analytics/groupSessions";

describe("groupEventsIntoSessions", () => {
	it("should return empty array for empty events", () => {
		const result = groupEventsIntoSessions([]);
		expect(result).toEqual([]);
	});

	it("should group events within the same session", () => {
		const now = new Date();
		const events = [
			{
				id: 1,
				eventType: "lesson_viewed",
				createdAt: now,
				metadata: {},
				processed: false,
			},
			{
				id: 2,
				eventType: "page_scrolled",
				createdAt: new Date(now.getTime() + 5 * 60 * 1000), // 5 min later
				metadata: {},
				processed: false,
			},
			{
				id: 3,
				eventType: "answers_submitted",
				createdAt: new Date(now.getTime() + 10 * 60 * 1000), // 10 min later
				metadata: {},
				processed: false,
			},
		];

		const result = groupEventsIntoSessions(events);

		expect(result).toHaveLength(1);
		expect(result[0].eventsCount).toBe(3);
	});

	it("should create separate sessions for events with large time gaps", () => {
		const now = new Date();
		const events = [
			{
				id: 1,
				eventType: "lesson_viewed",
				createdAt: now,
				metadata: {},
				processed: false,
			},
			{
				id: 2,
				eventType: "lesson_completed",
				createdAt: new Date(now.getTime() + 120 * 60 * 1000), // 2 hours later
				metadata: {},
				processed: false,
			},
		];

		const result = groupEventsIntoSessions(events);

		expect(result).toHaveLength(2);
		expect(result[0].eventsCount).toBe(1);
		expect(result[1].eventsCount).toBe(1);
	});

	it("should use custom gap minutes", () => {
		const now = new Date();
		const events = [
			{
				id: 1,
				eventType: "event1",
				createdAt: now,
				metadata: {},
				processed: false,
			},
			{
				id: 2,
				eventType: "event2",
				createdAt: new Date(now.getTime() + 20 * 60 * 1000), // 20 min later
				metadata: {},
				processed: false,
			},
		];

		// With default 60 min gap, should be one session
		const result1 = groupEventsIntoSessions(events);
		expect(result1).toHaveLength(1);

		// With 15 min gap, should be two sessions
		const result2 = groupEventsIntoSessions(events, 15);
		expect(result2).toHaveLength(2);
	});

	it("should sort events chronologically before grouping", () => {
		const now = new Date();
		const events = [
			{
				id: 3,
				eventType: "third",
				createdAt: new Date(now.getTime() + 20 * 60 * 1000),
				metadata: {},
				processed: false,
			},
			{
				id: 1,
				eventType: "first",
				createdAt: now,
				metadata: {},
				processed: false,
			},
			{
				id: 2,
				eventType: "second",
				createdAt: new Date(now.getTime() + 10 * 60 * 1000),
				metadata: {},
				processed: false,
			},
		];

		const result = groupEventsIntoSessions(events);

		expect(result).toHaveLength(1);
		// Events should be in reverse chronological order within a session
		expect(result[0].events[0].eventType).toBe("third");
		expect(result[0].events[1].eventType).toBe("second");
		expect(result[0].events[2].eventType).toBe("first");
	});

	it("should return sessions in reverse chronological order", () => {
		const now = new Date();
		const events = [
			{
				id: 1,
				eventType: "old_session",
				createdAt: now,
				metadata: {},
				processed: false,
			},
			{
				id: 2,
				eventType: "new_session",
				createdAt: new Date(now.getTime() + 120 * 60 * 1000), // 2 hours later
				metadata: {},
				processed: false,
			},
		];

		const result = groupEventsIntoSessions(events);

		expect(result).toHaveLength(2);
		// Most recent session should be first
		expect(result[0].events[0].eventType).toBe("new_session");
		expect(result[1].events[0].eventType).toBe("old_session");
	});

	it("should calculate session duration correctly", () => {
		const now = new Date();
		const events = [
			{
				id: 1,
				eventType: "start",
				createdAt: now,
				metadata: {},
				processed: false,
			},
			{
				id: 2,
				eventType: "end",
				createdAt: new Date(now.getTime() + 30 * 60 * 1000), // 30 min later
				metadata: {},
				processed: false,
			},
		];

		const result = groupEventsIntoSessions(events);

		expect(result).toHaveLength(1);
		expect(result[0].duration).toBe(30);
	});

	it("should determine main activity based on event types", () => {
		const now = new Date();
		const learningEvents = [
			{
				id: 1,
				eventType: "lesson_viewed",
				createdAt: now,
				metadata: { titleSlug: "aws-practitioner" },
				processed: false,
			},
			{
				id: 2,
				eventType: "answers_submitted",
				createdAt: new Date(now.getTime() + 5 * 60 * 1000),
				metadata: { titleSlug: "aws-practitioner" },
				processed: false,
			},
		];

		const result = groupEventsIntoSessions(learningEvents);

		expect(result[0].mainActivity).toContain("Studied");
	});

	it("should detect registration activity", () => {
		const now = new Date();
		const events = [
			{
				id: 1,
				eventType: "user_registered",
				createdAt: now,
				metadata: {},
				processed: false,
			},
		];

		const result = groupEventsIntoSessions(events);

		expect(result[0].mainActivity).toBe("New user registration");
	});

	it("should detect flashcard activity", () => {
		const now = new Date();
		const events = [
			{
				id: 1,
				eventType: "flashcards_viewed",
				createdAt: now,
				metadata: {},
				processed: false,
			},
			{
				id: 2,
				eventType: "flashcards_reviewed",
				createdAt: new Date(now.getTime() + 5 * 60 * 1000),
				metadata: {},
				processed: false,
			},
		];

		const result = groupEventsIntoSessions(events);

		expect(result[0].mainActivity).toBe("Reviewed flashcards");
	});

	it("should detect paywall viewing activity", () => {
		const now = new Date();
		const events = [
			{
				id: 1,
				eventType: "paywall_displayed",
				createdAt: now,
				metadata: {},
				processed: false,
			},
		];

		const result = groupEventsIntoSessions(events);

		expect(result[0].mainActivity).toBe("Viewed pricing");
	});

	it("should include formatted event descriptions", () => {
		const now = new Date();
		const events = [
			{
				id: 1,
				eventType: "lesson_viewed",
				createdAt: now,
				metadata: { loSlug: "test-lesson", titleSlug: "test-title" },
				processed: false,
			},
		];

		const result = groupEventsIntoSessions(events);

		expect(result[0].events[0].formatted).toBeDefined();
		expect(result[0].events[0].formatted.description).toContain("Viewed lesson");
		expect(result[0].events[0].formatted.category).toBe("navigation");
	});

	it("should set unique session IDs", () => {
		const now = new Date();
		const events = [
			{
				id: 1,
				eventType: "event1",
				createdAt: now,
				metadata: {},
				processed: false,
			},
			{
				id: 2,
				eventType: "event2",
				createdAt: new Date(now.getTime() + 120 * 60 * 1000),
				metadata: {},
				processed: false,
			},
		];

		const result = groupEventsIntoSessions(events);

		expect(result[0].id).not.toBe(result[1].id);
		expect(result[0].id).toContain("session-");
		expect(result[1].id).toContain("session-");
	});
});

describe("formatDuration", () => {
	it("should format duration less than 1 minute", () => {
		expect(formatDuration(0)).toBe("< 1 min");
		expect(formatDuration(0.5)).toBe("< 1 min");
	});

	it("should format duration in minutes", () => {
		expect(formatDuration(1)).toBe("1 min");
		expect(formatDuration(30)).toBe("30 min");
		expect(formatDuration(59)).toBe("59 min");
	});

	it("should format duration in hours", () => {
		expect(formatDuration(60)).toBe("1h");
		expect(formatDuration(120)).toBe("2h");
	});

	it("should format duration in hours and minutes", () => {
		expect(formatDuration(75)).toBe("1h 15m");
		expect(formatDuration(90)).toBe("1h 30m");
		expect(formatDuration(150)).toBe("2h 30m");
	});
});
