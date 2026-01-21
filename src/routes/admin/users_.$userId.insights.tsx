import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import dayjs from "dayjs";
import * as z from "zod/v4";
import { MetricCard } from "../../components/admin/MetricCard";
import Layout from "../../components/Layout";
import { loadSession } from "../../lib/authClient";
import db from "../../lib/db/db";
import { useTRPC } from "../../trpc/react";

const loadUser = createServerFn({ method: "GET" })
	.inputValidator(z.object({ userId: z.string() }))
	.handler(async ({ data: { userId } }) => {
		await loadSession();
		const user = await db
			.selectFrom("users")
			.select(["id", "name", "email"])
			.where("id", "=", userId)
			.executeTakeFirst();
		return user ?? null;
	});

export const Route = createFileRoute("/admin/users_/$userId/insights")({
	params: z.object({ userId: z.string() }),
	beforeLoad: async ({ context: { session } }) => {
		if (session?.role !== "admin") throw redirect({ to: "/" });
	},
	loader: async ({ params, context: { queryClient, trpc } }) => {
		const [, , , , user] = await Promise.all([
			queryClient.ensureQueryData(
				trpc.analytics.getUserLearningStats.queryOptions({
					userId: params.userId,
				}),
			),
			queryClient.ensureQueryData(
				trpc.analytics.getUserScoresByChapter.queryOptions({
					userId: params.userId,
				}),
			),
			queryClient.ensureQueryData(
				trpc.analytics.getUserStudyPatterns.queryOptions({
					userId: params.userId,
					days: 30,
				}),
			),
			queryClient.ensureQueryData(
				trpc.analytics.getUserDropoutAnalysis.queryOptions({
					userId: params.userId,
				}),
			),
			loadUser({ data: params }),
		]);
		return { user };
	},
	component: RouteComponent,
});

function RouteComponent() {
	const params = Route.useParams();
	const trpc = useTRPC();
	const { user } = Route.useLoaderData();

	const learningStats = useQuery(
		trpc.analytics.getUserLearningStats.queryOptions({ userId: params.userId }),
	);
	const scoresByChapter = useQuery(
		trpc.analytics.getUserScoresByChapter.queryOptions({
			userId: params.userId,
		}),
	);
	const studyPatterns = useQuery(
		trpc.analytics.getUserStudyPatterns.queryOptions({
			userId: params.userId,
			days: 30,
		}),
	);
	const dropoutAnalysis = useQuery(
		trpc.analytics.getUserDropoutAnalysis.queryOptions({
			userId: params.userId,
		}),
	);
	const stats = learningStats.data;
	const patterns = studyPatterns.data;
	const dropout = dropoutAnalysis.data;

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
					Learning Insights: {user?.name || user?.email || "Unknown User"}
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
				<Link
					to="/admin/users/$userId/analytics"
					params={{ userId: params.userId }}
					className="px-3 py-1 border rounded text-sm hover:bg-gray-50"
				>
					Events
				</Link>
				<span className="px-3 py-1 border rounded text-sm bg-blue-50 border-blue-200">
					Insights
				</span>
			</div>

			<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
				<MetricCard title="Titles Started" value={stats?.titlesStarted ?? 0} />
				<MetricCard
					title="Titles Completed"
					value={stats?.titlesCompleted ?? 0}
				/>
				<MetricCard
					title="Lessons Completed"
					value={stats?.lessonsCompleted ?? 0}
				/>
				<MetricCard
					title="Chapters Completed"
					value={stats?.chaptersCompleted ?? 0}
				/>
			</div>

			<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
				<MetricCard title="Total Events" value={stats?.totalEvents ?? 0} />
				<MetricCard
					title="Flashcards Reviewed"
					value={stats?.flashcardsReviewed ?? 0}
				/>
				<MetricCard
					title="Active Days (30d)"
					value={patterns?.totalActiveDays ?? 0}
				/>
				<MetricCard
					title="Avg Events/Day"
					value={patterns?.averageEventsPerDay ?? 0}
				/>
			</div>

			<div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
				<div className="bg-white rounded-lg shadow-sm p-4 border">
					<h2 className="text-lg font-semibold mb-4">Activity Timeline</h2>
					<div className="space-y-2">
						{stats?.firstActivity && (
							<div className="flex justify-between text-sm">
								<span className="text-gray-500">First Activity</span>
								<span>
									{dayjs(stats.firstActivity).format("MMM D, YYYY HH:mm")}
								</span>
							</div>
						)}
						{stats?.lastActivity && (
							<div className="flex justify-between text-sm">
								<span className="text-gray-500">Last Activity</span>
								<span>
									{dayjs(stats.lastActivity).format("MMM D, YYYY HH:mm")}
								</span>
							</div>
						)}
						{stats?.firstActivity && stats?.lastActivity && (
							<div className="flex justify-between text-sm">
								<span className="text-gray-500">Active Period</span>
								<span>
									{dayjs(stats.lastActivity).diff(
										dayjs(stats.firstActivity),
										"day",
									)}{" "}
									days
								</span>
							</div>
						)}
					</div>
				</div>

				<div className="bg-white rounded-lg shadow-sm p-4 border">
					<h2 className="text-lg font-semibold mb-4">Completion Analysis</h2>
					<div className="space-y-4">
						<div>
							<div className="flex justify-between text-sm mb-1">
								<span>Lesson Completion Rate</span>
								<span className="font-medium">
									{dropout?.completionRate ?? 0}%
								</span>
							</div>
							<div className="h-3 bg-gray-100 rounded overflow-hidden">
								<div
									className="h-full bg-green-500"
									style={{ width: `${dropout?.completionRate ?? 0}%` }}
								/>
							</div>
						</div>
						<div className="grid grid-cols-2 gap-4 text-sm">
							<div>
								<div className="text-gray-500">Lessons Started</div>
								<div className="text-lg font-medium">
									{dropout?.lessonsStarted ?? 0}
								</div>
							</div>
							<div>
								<div className="text-gray-500">Lessons Completed</div>
								<div className="text-lg font-medium">
									{dropout?.lessonsCompleted ?? 0}
								</div>
							</div>
						</div>
					</div>
				</div>
			</div>

			<div className="bg-white rounded-lg shadow-sm p-4 border mb-8">
				<h2 className="text-lg font-semibold mb-4">
					Daily Activity (Last 30 Days)
				</h2>
				{(patterns?.dailyActivity?.length ?? 0) > 0 ? (
					<div className="h-32 flex items-end gap-1">
						{(patterns?.dailyActivity ?? []).map((day) => {
							const maxCount = Math.max(
								...(patterns?.dailyActivity ?? []).map((d) => d.eventCount),
								1,
							);
							const height = Math.round((day.eventCount / maxCount) * 100);
							return (
								<div
									key={day.date}
									className="flex-1 bg-blue-400 hover:bg-blue-500 transition-colors rounded-t min-w-1"
									style={{ height: `${Math.max(height, 4)}%` }}
									title={`${day.date}: ${day.eventCount} events`}
								/>
							);
						})}
					</div>
				) : (
					<div className="text-gray-500 text-sm">
						No activity in the last 30 days
					</div>
				)}
			</div>

			<div className="bg-white rounded-lg shadow-sm p-4 border mb-8">
				<h2 className="text-lg font-semibold mb-4">Scores by Chapter</h2>
				{(scoresByChapter.data?.length ?? 0) > 0 ? (
					<div className="overflow-x-auto">
						<table className="w-full">
							<thead>
								<tr className="border-b bg-gray-50">
									<th className="text-left p-3">Title</th>
									<th className="text-left p-3">Chapter</th>
									<th className="text-center p-3">Questions</th>
									<th className="text-center p-3">Correct</th>
									<th className="text-center p-3">Score</th>
								</tr>
							</thead>
							<tbody>
								{(scoresByChapter.data ?? []).map((chapter) => (
									<tr
										key={`${chapter.titleSlug}-${chapter.chapterId}`}
										className="border-b hover:bg-gray-50"
									>
										<td className="p-3 text-sm">{chapter.titleName}</td>
										<td className="p-3">
											{chapter.chapterNum}. {chapter.chapterName}
										</td>
										<td className="p-3 text-center">
											{chapter.totalQuestions}
										</td>
										<td className="p-3 text-center">
											{chapter.correctAnswers}
										</td>
										<td className="p-3 text-center">
											<span
												className={`px-2 py-1 rounded text-sm ${
													chapter.score >= 80
														? "bg-green-100 text-green-800"
														: chapter.score >= 60
															? "bg-yellow-100 text-yellow-800"
															: "bg-red-100 text-red-800"
												}`}
											>
												{chapter.score}%
											</span>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				) : (
					<div className="text-gray-500 text-sm">
						No chapter scores available
					</div>
				)}
			</div>

			{(dropout?.incompleteLessons?.length ?? 0) > 0 && (
				<div className="bg-white rounded-lg shadow-sm p-4 border">
					<h2 className="text-lg font-semibold mb-4">Incomplete Lessons</h2>
					<div className="text-sm text-gray-500 mb-2">
						These lessons were started but not completed
					</div>
					<ul className="space-y-2">
						{(dropout?.incompleteLessons ?? []).map((lesson) => (
							<li
								key={lesson.id}
								className="p-2 border rounded flex justify-between items-center"
							>
								<span>{lesson.name}</span>
								<span className="text-sm text-gray-500">
									{lesson.chapterName}
								</span>
							</li>
						))}
					</ul>
				</div>
			)}
		</Layout>
	);
}
