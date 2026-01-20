import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import dayjs from "dayjs";
import { useMemo, useState } from "react";
import * as z from "zod/v4";
import { DateRangePicker } from "../../components/admin/DateRangePicker";
import { EventTypeFilter } from "../../components/admin/EventTypeFilter";
import Layout from "../../components/Layout";
import {
	formatEventDescription,
	getEventCategoryColor,
} from "../../lib/analytics/formatEvent";
import {
	formatDuration,
	groupEventsIntoSessions,
} from "../../lib/analytics/groupSessions";
import { loadSession } from "../../lib/authClient";
import db from "../../lib/db/db";
import { useTRPC } from "../../trpc/react";

const loadUserAnalyticsEvents = createServerFn({ method: "GET" })
	.inputValidator(z.object({ userId: z.string() }))
	.handler(async ({ data: { userId } }) => {
		await loadSession();
		const events = await db
			.selectFrom("analyticsEvents")
			.select(["id", "eventType", "metadata", "processed", "createdAt"])
			.where("userId", "=", userId)
			.orderBy("createdAt", "desc")
			.limit(500)
			.execute();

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

		return { events: enrichedEvents, userId };
	});

export const Route = createFileRoute("/admin/users_/$userId/analytics")({
	params: z.object({ userId: z.string() }),
	beforeLoad: async ({ context: { session } }) => {
		if (session?.role !== "admin") throw redirect({ to: "/" });
	},
	loader: async ({ params, context: { queryClient, trpc } }) => {
		await Promise.all([
			queryClient.ensureQueryData({
				queryKey: ["user", params.userId, "analytics"],
				queryFn: () => loadUserAnalyticsEvents({ data: params }),
			}),
			queryClient.ensureQueryData(trpc.admin.loadAllUsers.queryOptions()),
		]);
	},
	component: RouteComponent,
});

function RouteComponent() {
	const params = Route.useParams();
	const trpc = useTRPC();
	const loadUserAnalyticsFn = useServerFn(loadUserAnalyticsEvents);
	const queryKey = ["user", params.userId, "analytics"];

	const { data } = useQuery({
		queryKey,
		queryFn: () => loadUserAnalyticsFn({ data: params }),
	});

	const allUsers = useQuery(trpc.admin.loadAllUsers.queryOptions());
	const user = allUsers.data?.find((u) => u.id === params.userId);

	const { events = [] } = data ?? {};

	const [eventTypeFilter, setEventTypeFilter] = useState("");
	const [startDate, setStartDate] = useState<Date | null>(null);
	const [endDate, setEndDate] = useState<Date | null>(null);
	const [expandedSessions, setExpandedSessions] = useState<Set<string>>(
		new Set(),
	);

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
