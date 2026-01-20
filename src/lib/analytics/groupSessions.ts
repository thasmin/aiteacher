import type { AnalyticsEvent, FormattedEvent } from "./formatEvent";
import { formatEventDescription } from "./formatEvent";

interface Session {
	id: string;
	startTime: Date;
	endTime: Date;
	duration: number; // in minutes
	events: SessionEvent[];
	mainActivity: string;
	eventsCount: number;
}

interface SessionEvent extends AnalyticsEvent {
	formatted: FormattedEvent;
}

const SESSION_GAP_MINUTES = 60;

export function groupEventsIntoSessions(
	events: AnalyticsEvent[],
	gapMinutes = SESSION_GAP_MINUTES,
): Session[] {
	if (events.length === 0) return [];

	const sortedEvents = [...events].sort(
		(a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
	);

	const sessions: Session[] = [];
	let currentSessionEvents: SessionEvent[] = [];
	let sessionStartTime = new Date(sortedEvents[0].createdAt);

	for (const event of sortedEvents) {
		const eventTime = new Date(event.createdAt);
		const lastEventTime =
			currentSessionEvents.length > 0
				? new Date(
						currentSessionEvents[currentSessionEvents.length - 1].createdAt,
					)
				: sessionStartTime;

		const gapMs = eventTime.getTime() - lastEventTime.getTime();
		const gapMinutesActual = gapMs / (1000 * 60);

		if (gapMinutesActual > gapMinutes && currentSessionEvents.length > 0) {
			sessions.push(createSession(currentSessionEvents, sessionStartTime));
			currentSessionEvents = [];
			sessionStartTime = eventTime;
		}

		currentSessionEvents.push({
			...event,
			formatted: formatEventDescription(event),
		});
	}

	if (currentSessionEvents.length > 0) {
		sessions.push(createSession(currentSessionEvents, sessionStartTime));
	}

	return sessions.reverse();
}

function createSession(events: SessionEvent[], startTime: Date): Session {
	const endTime = new Date(events[events.length - 1].createdAt);
	const duration = Math.round(
		(endTime.getTime() - startTime.getTime()) / (1000 * 60),
	);

	return {
		id: `session-${startTime.getTime()}`,
		startTime,
		endTime,
		duration,
		events: [...events].reverse(),
		mainActivity: determineMainActivity(events),
		eventsCount: events.length,
	};
}

function determineMainActivity(events: SessionEvent[]): string {
	const activityCounts: Record<string, number> = {};
	const titles = new Set<string>();

	for (const event of events) {
		const type = event.eventType;
		activityCounts[type] = (activityCounts[type] || 0) + 1;

		const metadata = event.metadata || {};
		if (metadata.titleSlug && typeof metadata.titleSlug === "string") {
			titles.add(metadata.titleSlug.replace(/-/g, " "));
		}
	}

	const hasLearningEvents = events.some(
		(e) =>
			e.eventType.includes("lesson") ||
			e.eventType.includes("answer") ||
			e.eventType.includes("question"),
	);
	const hasFlashcards = events.some((e) => e.eventType.includes("flashcard"));
	const hasPaywall = events.some((e) => e.eventType.includes("paywall"));
	const hasRegistration = events.some((e) => e.eventType === "user_registered");

	const titleList = Array.from(titles);
	const titleStr = titleList.length > 0 ? titleList[0] : "";

	if (hasRegistration) {
		return "New user registration";
	}
	if (hasLearningEvents && titleStr) {
		return `Studied ${formatTitleCase(titleStr)}`;
	}
	if (hasFlashcards) {
		return "Reviewed flashcards";
	}
	if (hasPaywall) {
		return "Viewed pricing";
	}
	if (titleStr) {
		return `Browsed ${formatTitleCase(titleStr)}`;
	}

	return "General browsing";
}

function formatTitleCase(str: string): string {
	return str.replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatDuration(minutes: number): string {
	if (minutes < 1) return "< 1 min";
	if (minutes < 60) return `${minutes} min`;
	const hours = Math.floor(minutes / 60);
	const remainingMinutes = minutes % 60;
	if (remainingMinutes === 0) return `${hours}h`;
	return `${hours}h ${remainingMinutes}m`;
}

export type { Session, SessionEvent };
