import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import dayjs from "dayjs";
import { useMemo, useState } from "react";
import * as z from "zod/v4";
import { DateRangePicker } from "../../components/admin/DateRangePicker";
import { EventTypeFilter } from "../../components/admin/EventTypeFilter";
import Layout from "../../components/Layout";
import { SUMMARY_STALENESS_BUFFER_MS } from "../../lib/analytics/constants";
import {
	formatEventDescription,
	getEventCategoryColor,
	getEventTypeLabel,
} from "../../lib/analytics/formatEvent";
import {
	formatDuration,
	groupEventsIntoSessions,
} from "../../lib/analytics/groupSessions";
import { loadSession } from "../../lib/authClient";
import db from "../../lib/db/db";
import llmOperations from "../../lib/openai/operations";

const loadUserAnalyticsEvents = createServerFn({ method: "GET" })
	.inputValidator(z.object({ userId: z.string() }))
	.handler(async ({ data: { userId } }) => {
		await loadSession();
		const [events, user] = await Promise.all([
			db
				.selectFrom("analyticsEvents")
				.select(["id", "eventType", "metadata", "processed", "createdAt"])
				.where("userId", "=", userId)
				.orderBy("createdAt", "desc")
				.limit(500)
				.execute(),
			db
				.selectFrom("users")
				.select(["id", "name", "email"])
				.where("id", "=", userId)
				.executeTakeFirst(),
		]);

		// Extract unique IDs from metadata to look up names
		const titleIds = new Set<number>();
		const chapterIds = new Set<number>();
		const loIds = new Set<number>();

		for (const event of events) {
			const meta = event.metadata as Record<string, unknown>;
			if (typeof meta?.titleId === "number") titleIds.add(meta.titleId);
			if (typeof meta?.chapterId === "number") chapterIds.add(meta.chapterId);
			if (typeof meta?.loId === "number") loIds.add(meta.loId);
		}

		// Fetch names in batch
		const [titles, chapters, los] = await Promise.all([
			titleIds.size > 0
				? db
						.selectFrom("titles")
						.select(["id", "name"])
						.where("id", "in", [...titleIds])
						.execute()
				: [],
			chapterIds.size > 0
				? db
						.selectFrom("chapters")
						.select(["id", "name"])
						.where("id", "in", [...chapterIds])
						.execute()
				: [],
			loIds.size > 0
				? db
						.selectFrom("learningObjectives")
						.select(["id", "name"])
						.where("id", "in", [...loIds])
						.execute()
				: [],
		]);

		// Create lookup maps
		const titleMap = new Map(titles.map((t) => [t.id, t.name]));
		const chapterMap = new Map(chapters.map((c) => [c.id, c.name]));
		const loMap = new Map(los.map((l) => [l.id, l.name]));

		// Enrich events with names
		const enrichedEvents = events.map((event) => {
			const meta = event.metadata;
			const enrichedMeta = { ...meta };

			const titleId = meta?.titleId;
			const chapterId = meta?.chapterId;
			const loId = meta?.loId;

			if (typeof titleId === "number" && !meta?.titleName) {
				(enrichedMeta as Record<string, unknown>).titleName =
					titleMap.get(titleId);
			}
			if (typeof chapterId === "number" && !meta?.chapterName) {
				(enrichedMeta as Record<string, unknown>).chapterName =
					chapterMap.get(chapterId);
			}
			if (typeof loId === "number" && !meta?.loName) {
				(enrichedMeta as Record<string, unknown>).loName = loMap.get(loId);
			}

			return { ...event, metadata: enrichedMeta };
		});

		return { events: enrichedEvents, userId, user: user ?? null };
	});

const generateEventSummary = createServerFn({ method: "POST" })
	.inputValidator(
		z.object({
			userId: z.string(),
			userName: z.string(),
			userEmail: z.string(),
			userCreatedAt: z.string(),
			events: z.array(
				z.object({
					eventType: z.string(),
					createdAt: z.string(),
					metadata: z.record(z.string(), z.unknown()),
				}),
			),
		}),
	)
	.handler(async ({ data }) => {
		await loadSession();

		const { userId, events, userName, userEmail, userCreatedAt } = data;

		// Calculate metrics from events
		const metrics = {
			totalEvents: events.length,
			lessonsStarted: events.filter((e) => e.eventType === "lesson_started")
				.length,
			lessonsCompleted: events.filter((e) => e.eventType === "lesson_completed")
				.length,
			chaptersCompleted: events.filter(
				(e) => e.eventType === "chapter_completed",
			).length,
			titlesStarted: events.filter((e) => e.eventType === "title_started")
				.length,
			titlesCompleted: events.filter((e) => e.eventType === "title_completed")
				.length,
			paywallViews: events.filter((e) => e.eventType === "paywall_displayed")
				.length,
			subscribeClicks: events.filter(
				(e) => e.eventType === "paywall_subscribe_clicked",
			).length,
			purchaseClicks: events.filter(
				(e) => e.eventType === "paywall_purchase_clicked",
			).length,
		};

		// Create timeline of recent events (limit to 30 most recent)
		const recentEvents = events.slice(0, 30);
		const eventTimeline = recentEvents
			.map((e) => {
				const date = dayjs(e.createdAt).format("MMM D, HH:mm");
				const meta = e.metadata;
				let details = "";
				if (meta.titleName) details += ` (${meta.titleName})`;
				if (meta.loName) details += ` - ${meta.loName}`;
				return `- ${date}: ${getEventTypeLabel(e.eventType)}${details}`;
			})
			.join("\n");

		const result = await llmOperations.parse.userEventSummary({
			userName: userName || "Unknown",
			userEmail: userEmail || "Unknown",
			registrationDate: userCreatedAt
				? dayjs(userCreatedAt).format("MMM D, YYYY")
				: "Unknown",
			totalEvents: String(metrics.totalEvents),
			lessonsStarted: String(metrics.lessonsStarted),
			lessonsCompleted: String(metrics.lessonsCompleted),
			chaptersCompleted: String(metrics.chaptersCompleted),
			titlesStarted: String(metrics.titlesStarted),
			titlesCompleted: String(metrics.titlesCompleted),
			paywallViews: String(metrics.paywallViews),
			subscribeClicks: String(metrics.subscribeClicks),
			purchaseClicks: String(metrics.purchaseClicks),
			eventTimeline,
		});

		// Get the latest event timestamp
		const latestEventAt =
			events.length > 0 ? new Date(events[0].createdAt) : new Date();

		// Save to database (upsert)
		await db
			.insertInto("userEventSummaries")
			.values({
				userId,
				summary: result.summary,
				funnelStage: result.funnelStage,
				engagementLevel: result.engagementLevel,
				lastEventAt: latestEventAt,
				updatedAt: new Date(),
			})
			.onConflict((oc) =>
				oc.column("userId").doUpdateSet({
					summary: result.summary,
					funnelStage: result.funnelStage,
					engagementLevel: result.engagementLevel,
					lastEventAt: latestEventAt,
					updatedAt: new Date(),
				}),
			)
			.execute();

		return result;
	});

const loadUserSummary = createServerFn({ method: "GET" })
	.inputValidator(z.object({ userId: z.string() }))
	.handler(async ({ data: { userId } }) => {
		await loadSession();
		const summary = await db
			.selectFrom("userEventSummaries")
			.select(["summary", "funnelStage", "engagementLevel", "lastEventAt"])
			.where("userId", "=", userId)
			.executeTakeFirst();
		return summary ?? null;
	});

export const Route = createFileRoute("/admin/users_/$userId/analytics")({
	params: z.object({ userId: z.string() }),
	beforeLoad: async ({ context: { session } }) => {
		if (session?.role !== "admin") throw redirect({ to: "/" });
	},
	loader: async ({ params, context: { queryClient } }) => {
		const [analyticsData, summaryData] = await Promise.all([
			queryClient.ensureQueryData({
				queryKey: ["user", params.userId, "analytics"],
				queryFn: () => loadUserAnalyticsEvents({ data: params }),
			}),
			queryClient.ensureQueryData({
				queryKey: ["user", params.userId, "summary"],
				queryFn: () => loadUserSummary({ data: params }),
			}),
		]);
		return {
			user: analyticsData.user,
			events: analyticsData.events,
			initialSummary: summaryData,
		};
	},
	component: RouteComponent,
});

function RouteComponent() {
	const params = Route.useParams();
	const queryClient = Route.useRouteContext().queryClient;
	const {
		user,
		events: initialEvents,
		initialSummary,
	} = Route.useLoaderData();
	const loadUserAnalyticsFn = useServerFn(loadUserAnalyticsEvents);
	const generateSummaryFn = useServerFn(generateEventSummary);
	const loadSummaryFn = useServerFn(loadUserSummary);
	const queryKey = ["user", params.userId, "analytics"];
	const summaryQueryKey = ["user", params.userId, "summary"];

	const { data } = useQuery({
		queryKey,
		queryFn: () => loadUserAnalyticsFn({ data: params }),
		initialData: { events: initialEvents, userId: params.userId, user },
	});

	const { data: savedSummary } = useQuery({
		queryKey: summaryQueryKey,
		queryFn: () => loadSummaryFn({ data: params }),
		initialData: initialSummary,
	});

	const { events = [] } = data ?? {};

	// Check if there are new events since the last summary
	// Use a buffer to account for timestamp precision differences
	const hasNewEventsSinceSummary = useMemo(() => {
		if (!savedSummary || events.length === 0) return false;
		const latestEventAt = new Date(events[0].createdAt).getTime();
		const lastSummaryAt = new Date(savedSummary.lastEventAt).getTime();
		return latestEventAt > lastSummaryAt + SUMMARY_STALENESS_BUFFER_MS;
	}, [savedSummary, events]);

	const [eventTypeFilter, setEventTypeFilter] = useState("");
	const [startDate, setStartDate] = useState<Date | null>(null);
	const [endDate, setEndDate] = useState<Date | null>(null);
	const [expandedSessions, setExpandedSessions] = useState<Set<string>>(
		new Set(),
	);

	// Find registration date from events
	const registrationEvent = events.find(
		(e) => e.eventType === "user_registered",
	);
	const registrationDate = registrationEvent?.createdAt?.toString() || "";

	const summaryMutation = useMutation({
		mutationFn: () =>
			generateSummaryFn({
				data: {
					userId: params.userId,
					userName: user?.name || "",
					userEmail: user?.email || "",
					userCreatedAt: registrationDate,
					events: events.map((e) => ({
						eventType: e.eventType,
						createdAt: e.createdAt.toString(),
						metadata: e.metadata as Record<string, unknown>,
					})),
				},
			}),
		onSuccess: () => {
			// Invalidate the summary query to update displayed data
			queryClient.invalidateQueries({ queryKey: summaryQueryKey });
		},
	});

	const filteredEvents = useMemo(() => {
		return events.filter((event) => {
			if (eventTypeFilter && event.eventType !== eventTypeFilter) {
				return false;
			}
			if (startDate && new Date(event.createdAt) < startDate) {
				return false;
			}
			if (endDate) {
				const endOfDay = new Date(endDate);
				endOfDay.setHours(23, 59, 59, 999);
				if (new Date(event.createdAt) > endOfDay) {
					return false;
				}
			}
			return true;
		});
	}, [events, eventTypeFilter, startDate, endDate]);

	const sessions = useMemo(() => {
		return groupEventsIntoSessions(
			filteredEvents.map((e) => ({
				...e,
				metadata: e.metadata as Record<string, unknown>,
			})),
		);
	}, [filteredEvents]);

	const toggleSession = (sessionId: string) => {
		setExpandedSessions((prev) => {
			const next = new Set(prev);
			if (next.has(sessionId)) {
				next.delete(sessionId);
			} else {
				next.add(sessionId);
			}
			return next;
		});
	};

	const expandAll = () => {
		setExpandedSessions(new Set(sessions.map((s) => s.id)));
	};

	const collapseAll = () => {
		setExpandedSessions(new Set());
	};

	return (
		<Layout>
			<div className="flex items-center gap-4 mb-6">
				<Link
					to="/admin/users"
					className="text-blue-600 hover:underline text-sm"
				>
					&larr; Back to Users
				</Link>
				<h1 className="text-2xl font-bold">
					Events: {user?.name || user?.email || "Unknown User"}
				</h1>
			</div>

			<div className="flex gap-2 mb-6">
				<Link
					to="/admin/users/$userId/progress"
					params={{ userId: params.userId }}
					className="px-3 py-1 border rounded text-sm hover:bg-gray-50"
				>
					Progress
				</Link>
				<span className="px-3 py-1 border rounded text-sm bg-blue-50 border-blue-200">
					Events
				</span>
				<Link
					to="/admin/users/$userId/insights"
					params={{ userId: params.userId }}
					className="px-3 py-1 border rounded text-sm hover:bg-gray-50"
				>
					Insights
				</Link>
			</div>

			<div className="bg-white rounded-lg shadow-sm p-4 border mb-4">
				<div className="flex flex-wrap items-center gap-4">
					<EventTypeFilter
						value={eventTypeFilter}
						onChange={setEventTypeFilter}
					/>
					<DateRangePicker
						startDate={startDate}
						endDate={endDate}
						onStartDateChange={setStartDate}
						onEndDateChange={setEndDate}
					/>
					<div className="flex gap-2 ml-auto">
						<button
							type="button"
							className={`px-3 py-1 text-sm border rounded disabled:opacity-50 ${
								hasNewEventsSinceSummary
									? "bg-red-50 border-red-200 text-red-700 hover:bg-red-100"
									: "bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100"
							}`}
							onClick={() => summaryMutation.mutate()}
							disabled={summaryMutation.isPending || events.length === 0}
						>
							{summaryMutation.isPending
								? "Generating..."
								: savedSummary
									? hasNewEventsSinceSummary
										? "Update Summary"
										: "Regenerate Summary"
									: "Generate AI Summary"}
						</button>
						<button
							type="button"
							className="px-2 py-1 text-sm border rounded hover:bg-gray-50"
							onClick={expandAll}
						>
							Expand All
						</button>
						<button
							type="button"
							className="px-2 py-1 text-sm border rounded hover:bg-gray-50"
							onClick={collapseAll}
						>
							Collapse All
						</button>
					</div>
				</div>
			</div>

			{(savedSummary || summaryMutation.data) && (
				<div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-4">
					<div className="flex items-start justify-between">
						<div>
							<div className="flex items-center gap-2 mb-2">
								<span className="text-sm font-medium text-blue-900">
									AI Summary
								</span>
								{hasNewEventsSinceSummary && (
									<span className="px-2 py-0.5 rounded text-xs bg-red-100 text-red-800">
										new events
									</span>
								)}
								<span
									className={`px-2 py-0.5 rounded text-xs ${
										(
											summaryMutation.data?.funnelStage ||
												savedSummary?.funnelStage
										) === "converted"
											? "bg-green-100 text-green-800"
											: (summaryMutation.data?.funnelStage ||
														savedSummary?.funnelStage) === "clicked_purchase"
												? "bg-yellow-100 text-yellow-800"
												: (summaryMutation.data?.funnelStage ||
															savedSummary?.funnelStage) === "saw_paywall"
													? "bg-orange-100 text-orange-800"
													: "bg-gray-100 text-gray-800"
									}`}
								>
									{(
										summaryMutation.data?.funnelStage ||
										savedSummary?.funnelStage ||
										""
									).replace(/_/g, " ")}
								</span>
								<span
									className={`px-2 py-0.5 rounded text-xs ${
										(
											summaryMutation.data?.engagementLevel ||
												savedSummary?.engagementLevel
										) === "high"
											? "bg-green-100 text-green-800"
											: (summaryMutation.data?.engagementLevel ||
														savedSummary?.engagementLevel) === "medium"
												? "bg-yellow-100 text-yellow-800"
												: "bg-gray-100 text-gray-800"
									}`}
								>
									{summaryMutation.data?.engagementLevel ||
										savedSummary?.engagementLevel}{" "}
									engagement
								</span>
							</div>
							<p className="text-sm text-blue-800">
								{summaryMutation.data?.summary || savedSummary?.summary}
							</p>
						</div>
					</div>
				</div>
			)}

			{summaryMutation.isError && (
				<div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-4">
					<p className="text-sm text-red-800">
						Failed to generate summary. Please try again.
					</p>
				</div>
			)}

			<div className="text-sm text-gray-500 mb-4">
				{sessions.length} sessions, {filteredEvents.length} events
				{(eventTypeFilter || startDate || endDate) && (
					<span className="ml-2">(filtered from {events.length} total)</span>
				)}
			</div>

			{sessions.length === 0 ? (
				<div className="bg-white rounded-lg shadow-sm p-6 text-gray-500">
					No analytics events recorded
				</div>
			) : (
				<div className="space-y-4">
					{sessions.map((session) => {
						const isExpanded = expandedSessions.has(session.id);
						return (
							<div
								key={session.id}
								className="bg-white rounded-lg shadow-sm border overflow-hidden"
							>
								<button
									type="button"
									className="w-full p-4 flex items-center justify-between hover:bg-gray-50 transition-colors"
									onClick={() => toggleSession(session.id)}
								>
									<div className="flex items-center gap-4">
										<div className="text-lg font-medium">
											{session.mainActivity}
										</div>
										<div className="text-sm text-gray-500">
											{session.eventsCount} events
										</div>
									</div>
									<div className="flex items-center gap-4 text-sm text-gray-500">
										<span>{formatDuration(session.duration)}</span>
										<span>
											{dayjs(session.startTime).format("MMM D, YYYY HH:mm")}
										</span>
										<span
											className={`transform transition-transform ${isExpanded ? "rotate-180" : ""}`}
										>
											&#9662;
										</span>
									</div>
								</button>

								{isExpanded && (
									<div className="border-t p-4 space-y-2">
										{session.events.map((event) => {
											const formatted = formatEventDescription({
												...event,
												metadata: event.metadata as Record<string, unknown>,
											});
											return (
												<div
													key={event.id}
													className="flex items-start gap-3 p-2 rounded hover:bg-gray-50"
												>
													<div className="text-xs text-gray-400 w-20 shrink-0 pt-0.5">
														{dayjs(event.createdAt).format("HH:mm:ss")}
													</div>
													<div className="flex-1">
														<div className="flex items-center gap-2">
															<span
																className={`px-2 py-0.5 rounded text-xs ${getEventCategoryColor(formatted.category)}`}
															>
																{formatted.category}
															</span>
															<span className="text-sm">
																{formatted.description}
															</span>
														</div>
													</div>
													<div className="text-xs text-gray-400">
														{event.processed ? (
															<span className="text-green-600">processed</span>
														) : (
															<span className="text-yellow-600">pending</span>
														)}
													</div>
												</div>
											);
										})}
									</div>
								)}
							</div>
						);
					})}
				</div>
			)}
		</Layout>
	);
}
