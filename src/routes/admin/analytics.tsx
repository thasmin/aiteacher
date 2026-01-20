import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import dayjs from "dayjs";
import { useState } from "react";
import { DateRangePicker } from "../../components/admin/DateRangePicker";
import { MetricCard } from "../../components/admin/MetricCard";
import Layout from "../../components/Layout";
import { getEventTypeLabel } from "../../lib/analytics/formatEvent";
import { useTRPC } from "../../trpc/react";

export const Route = createFileRoute("/admin/analytics")({
	component: RouteComponent,
	loader: async ({ context: { session, queryClient, trpc } }) => {
		if (session?.role !== "admin") throw redirect({ to: "/" });
		await Promise.all([
			queryClient.ensureQueryData(
				trpc.analytics.getActiveUserCounts.queryOptions(),
			),
			queryClient.ensureQueryData(
				trpc.analytics.getFunnelMetrics.queryOptions(),
			),
			queryClient.ensureQueryData(
				trpc.analytics.getRecentActivity.queryOptions({ limit: 20 }),
			),
			queryClient.ensureQueryData(
				trpc.analytics.getTopUsersByEngagement.queryOptions({ limit: 10 }),
			),
			queryClient.ensureQueryData(
				trpc.analytics.getDailyActiveUsers.queryOptions({ days: 30 }),
			),
			queryClient.ensureQueryData(
				trpc.analytics.getRecentlyActiveUsers.queryOptions({ limit: 10 }),
			),
		]);
	},
});

function RouteComponent() {
	const trpc = useTRPC();
	const [startDate, setStartDate] = useState<Date | null>(null);
	const [endDate, setEndDate] = useState<Date | null>(null);

	// Use useSuspenseQuery for prefetched data to prevent hydration mismatches
	const activeUsers = useSuspenseQuery(
		trpc.analytics.getActiveUserCounts.queryOptions(),
	);
	const funnelMetrics = useSuspenseQuery(
		trpc.analytics.getFunnelMetrics.queryOptions(),
	);
	const recentActivity = useSuspenseQuery(
		trpc.analytics.getRecentActivity.queryOptions({ limit: 20 }),
	);
	const topUsers = useSuspenseQuery(
		trpc.analytics.getTopUsersByEngagement.queryOptions({ limit: 10 }),
	);
	const dailyActiveUsers = useSuspenseQuery(
		trpc.analytics.getDailyActiveUsers.queryOptions({ days: 30 }),
	);
	const recentlyActiveUsers = useSuspenseQuery(
		trpc.analytics.getRecentlyActiveUsers.queryOptions({ limit: 10 }),
	);
	// Keep useQuery for dynamic filters (not prefetched)
	const eventCounts = useQuery(
		trpc.analytics.getEventCountsByType.queryOptions({
			startDate: startDate ?? undefined,
			endDate: endDate ?? undefined,
		}),
	);

	const funnel = funnelMetrics.data;
	const maxFunnelCount = Math.max(...funnel.map((f) => f.count), 1);

	return (
		<Layout>
			<h1 className="text-2xl font-bold mb-6">Analytics Dashboard</h1>

			<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
				<MetricCard
					title="Daily Active Users"
					value={activeUsers.data.dau}
				/>
				<MetricCard
					title="Weekly Active Users"
					value={activeUsers.data.wau}
				/>
				<MetricCard
					title="Monthly Active Users"
					value={activeUsers.data.mau}
				/>
				<MetricCard
					title="Total Users"
					value={activeUsers.data.totalUsers}
				/>
			</div>

			<div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
				<div className="bg-white rounded-lg shadow-sm p-4 border">
					<h2 className="text-lg font-semibold mb-4">User Funnel</h2>
					<div className="space-y-3">
						{funnel.map((stage, index) => {
							const percentage = Math.round(
								(stage.count / maxFunnelCount) * 100,
							);
							const conversionRate =
								index > 0 && funnel[index - 1].count > 0
									? Math.round((stage.count / funnel[index - 1].count) * 100)
									: 100;
							return (
								<div key={stage.stage}>
									<div className="flex justify-between text-sm mb-1">
										<span>{stage.stage}</span>
										<span className="text-gray-500">
											{stage.count} users
											{index > 0 && (
												<span className="ml-2 text-xs">
													({conversionRate}% conversion)
												</span>
											)}
										</span>
									</div>
									<div className="h-6 bg-gray-100 rounded overflow-hidden">
										<div
											className="h-full bg-blue-500 transition-all"
											style={{ width: `${percentage}%` }}
										/>
									</div>
								</div>
							);
						})}
					</div>
				</div>

				<div className="bg-white rounded-lg shadow-sm p-4 border">
					<h2 className="text-lg font-semibold mb-4">
						Daily Active Users (30 days)
					</h2>
					<div className="h-48 flex items-end gap-1">
						{dailyActiveUsers.data.map((day) => {
							const maxCount = Math.max(
								...dailyActiveUsers.data.map((d) => d.count),
								1,
							);
							const height = Math.round((day.count / maxCount) * 100);
							return (
								<div
									key={day.date}
									className="flex-1 bg-blue-400 hover:bg-blue-500 transition-colors rounded-t"
									style={{ height: `${Math.max(height, 4)}%` }}
									title={`${day.date}: ${day.count} users`}
								/>
							);
						})}
					</div>
					<div className="flex justify-between text-xs text-gray-500 mt-2">
						<span>
							{dailyActiveUsers.data[0]?.date
								? dayjs(dailyActiveUsers.data[0].date).format("MMM D")
								: ""}
						</span>
						<span>
							{dailyActiveUsers.data[dailyActiveUsers.data.length - 1]?.date
								? dayjs(
										dailyActiveUsers.data[dailyActiveUsers.data.length - 1]
											.date,
									).format("MMM D")
								: ""}
						</span>
					</div>
				</div>
			</div>

			<div className="bg-white rounded-lg shadow-sm p-4 border mb-8">
				<div className="flex items-center justify-between mb-4">
					<h2 className="text-lg font-semibold">Event Counts by Type</h2>
					<DateRangePicker
						startDate={startDate}
						endDate={endDate}
						onStartDateChange={setStartDate}
						onEndDateChange={setEndDate}
					/>
				</div>
				<div className="overflow-x-auto">
					<table className="w-full">
						<thead>
							<tr className="border-b bg-gray-50">
								<th className="text-left p-3">Event Type</th>
								<th className="text-right p-3">Count</th>
								<th className="text-left p-3">First Occurrence</th>
								<th className="text-left p-3">Last Occurrence</th>
							</tr>
						</thead>
						<tbody>
							{(eventCounts.data ?? []).map((event) => (
								<tr key={event.eventType} className="border-b hover:bg-gray-50">
									<td className="p-3">{getEventTypeLabel(event.eventType)}</td>
									<td className="p-3 text-right font-mono">
										{Number(event.count).toLocaleString()}
									</td>
									<td className="p-3 text-sm text-gray-500">
										{event.firstOccurrence
											? dayjs(event.firstOccurrence).format("MMM D, YYYY HH:mm")
											: "-"}
									</td>
									<td className="p-3 text-sm text-gray-500">
										{event.lastOccurrence
											? dayjs(event.lastOccurrence).format("MMM D, YYYY HH:mm")
											: "-"}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			</div>

			<div className="bg-white rounded-lg shadow-sm p-4 border mb-8">
				<h2 className="text-lg font-semibold mb-4">Recently Active Users</h2>
				<div className="overflow-x-auto">
					<table className="w-full">
						<thead>
							<tr className="border-b bg-gray-50">
								<th className="text-left p-2">User</th>
								<th className="text-left p-2">Analytics</th>
								<th className="text-right p-2">Events</th>
								<th className="text-right p-2">Evaluations</th>
								<th className="text-left p-2">Last Activity</th>
								<th className="text-left p-2">Actions</th>
							</tr>
						</thead>
						<tbody>
							{recentlyActiveUsers.data.map((user) => (
								<tr key={user.userId} className="border-b hover:bg-gray-50">
									<td className="p-2">
										<div className="font-medium">{user.name || "No name"}</div>
										<div className="text-xs text-gray-500">{user.email}</div>
									</td>
									<td className="p-2">
										{user.funnelStage ? (
											<div className="flex flex-wrap items-center gap-1">
												{user.hasNewEvents && (
													<span className="px-1.5 py-0.5 rounded text-xs bg-red-100 text-red-800">
														new
													</span>
												)}
												<span
													className={`px-1.5 py-0.5 rounded text-xs ${
														user.funnelStage === "converted"
															? "bg-green-100 text-green-800"
															: user.funnelStage === "clicked_purchase"
																? "bg-yellow-100 text-yellow-800"
																: user.funnelStage === "saw_paywall"
																	? "bg-orange-100 text-orange-800"
																	: "bg-gray-100 text-gray-800"
													}`}
												>
													{user.funnelStage.replace(/_/g, " ")}
												</span>
												<span
													className={`px-1.5 py-0.5 rounded text-xs ${
														user.engagementLevel === "high"
															? "bg-green-100 text-green-800"
															: user.engagementLevel === "medium"
																? "bg-yellow-100 text-yellow-800"
																: "bg-gray-100 text-gray-800"
													}`}
												>
													{user.engagementLevel}
												</span>
											</div>
										) : (
											<span className="text-xs text-gray-400">—</span>
										)}
									</td>
									<td className="p-2 text-right font-mono text-sm">
										{user.eventCount.toLocaleString()}
									</td>
									<td className="p-2 text-right font-mono text-sm">
										{user.completedEvaluations.toLocaleString()}
									</td>
									<td className="p-2 text-sm text-gray-500">
										{user.lastActivity
											? dayjs(user.lastActivity).format("MMM D, HH:mm")
											: "-"}
									</td>
									<td className="p-2">
										<div className="flex gap-2">
											<Link
												to="/admin/users/$userId/analytics"
												params={{ userId: user.userId }}
												className="text-xs text-blue-600 hover:underline"
											>
												Events
											</Link>
											<Link
												to="/admin/users/$userId/insights"
												params={{ userId: user.userId }}
												className="text-xs text-blue-600 hover:underline"
											>
												Insights
											</Link>
										</div>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			</div>

			<div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
				<div className="bg-white rounded-lg shadow-sm p-4 border">
					<h2 className="text-lg font-semibold mb-4">Recent Activity</h2>
					<div className="space-y-2 max-h-96 overflow-y-auto">
						{recentActivity.data.map((event) => (
							<div
								key={event.id}
								className="flex items-center justify-between p-2 border rounded hover:bg-gray-50"
							>
								<div>
									<div className="text-sm font-medium">
										{getEventTypeLabel(event.eventType)}
									</div>
									<Link
										to="/admin/users/$userId/analytics"
										params={{ userId: event.userId }}
										className="text-xs text-blue-600 hover:underline"
									>
										{event.userName || event.userEmail || "Unknown User"}
									</Link>
								</div>
								<div className="text-xs text-gray-500">
									{dayjs(event.createdAt).format("MMM D, HH:mm")}
								</div>
							</div>
						))}
					</div>
				</div>

				<div className="bg-white rounded-lg shadow-sm p-4 border">
					<h2 className="text-lg font-semibold mb-4">
						Top Users by Engagement
					</h2>
					<div className="overflow-x-auto">
						<table className="w-full">
							<thead>
								<tr className="border-b bg-gray-50">
									<th className="text-left p-2">User</th>
									<th className="text-right p-2">Events</th>
									<th className="text-left p-2">Last Active</th>
								</tr>
							</thead>
							<tbody>
								{topUsers.data.map((user) => (
									<tr key={user.userId} className="border-b hover:bg-gray-50">
										<td className="p-2">
											<Link
												to="/admin/users/$userId/insights"
												params={{ userId: user.userId }}
												className="text-blue-600 hover:underline"
											>
												{user.name || user.email || "Unknown"}
											</Link>
										</td>
										<td className="p-2 text-right font-mono">
											{user.eventCount.toLocaleString()}
										</td>
										<td className="p-2 text-sm text-gray-500">
											{user.lastActive
												? dayjs(user.lastActive).format("MMM D, HH:mm")
												: "-"}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</div>
			</div>
		</Layout>
	);
}
