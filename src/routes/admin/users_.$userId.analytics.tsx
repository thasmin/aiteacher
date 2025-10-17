import { useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import dayjs from "dayjs";
import * as z from "zod/v4";
import Layout from "../../components/Layout";
import { loadSession } from "../../lib/authClient";
import db from "../../lib/db/db";

const loadUserAnalyticsEvents = createServerFn({ method: "GET" })
	.inputValidator(z.object({ userId: z.string() }))
	.handler(async ({ data: { userId } }) => {
		await loadSession();
		const events = await db
			.selectFrom("analyticsEvents")
			.select(["id", "eventType", "metadata", "processed", "createdAt"])
			.where("userId", "=", userId)
			.orderBy("createdAt", "desc")
			.execute();

		return { events, userId };
	});

export const Route = createFileRoute("/admin/users_/$userId/analytics")({
	params: z.object({ userId: z.string() }),
	beforeLoad: async () => {
		const session = await loadSession();
		if (session?.role !== "admin") throw redirect({ to: "/" });
	},
	loader: async ({ params, context: { queryClient } }) => {
		await queryClient.ensureQueryData({
			queryKey: ["user", params.userId, "analytics"],
			queryFn: () => loadUserAnalyticsEvents({ data: params }),
		});
	},
	component: RouteComponent,
});

interface AnalyticsEvent {
	id: number;
	eventType: string;
	metadata: unknown;
	processed: boolean;
	createdAt: Date;
}

function RouteComponent() {
	const params = Route.useParams();
	const loadUserAnalyticsFn = useServerFn(loadUserAnalyticsEvents);
	const queryKey = ["user", params.userId, "analytics"];

	const { data } = useQuery({
		queryKey,
		queryFn: () => loadUserAnalyticsFn({ data: params }),
	});

	const { events = [] } = data ?? {};

	return (
		<Layout>
			<h1 className="text-2xl font-bold mb-6">Analytics Events</h1>

			<div className="bg-white rounded-lg shadow-sm">
				{events.length === 0 ? (
					<div className="p-6 text-gray-500">No analytics events recorded</div>
				) : (
					<div className="overflow-x-auto">
						<table className="w-full">
							<thead>
								<tr className="border-b bg-gray-50">
									<th className="text-left p-3">Event Type</th>
									<th className="text-left p-3">Created At</th>
									<th className="text-left p-3">Processed</th>
									<th className="text-left p-3">Metadata</th>
								</tr>
							</thead>
							<tbody>
								{(events as unknown as AnalyticsEvent[]).map((event) => (
									<tr key={event.id} className="border-b hover:bg-gray-50">
										<td className="p-3 font-mono text-sm">{event.eventType}</td>
										<td className="p-3 text-sm">
											{dayjs(event.createdAt as unknown as Date).format(
												"MMM D, YYYY HH:mm:ss",
											)}
										</td>
										<td className="p-3">
											<span
												className={`px-2 py-1 rounded text-sm ${
													event.processed
														? "bg-green-100 text-green-800"
														: "bg-yellow-100 text-yellow-800"
												}`}
											>
												{event.processed ? "Processed" : "Pending"}
											</span>
										</td>
										<td className="p-3">
											<code className="bg-gray-100 p-1 rounded text-xs">
												{JSON.stringify(event.metadata, null, 2)}
											</code>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				)}
			</div>

			<div className="mt-4">
				<p className="text-sm text-gray-600">
					Total Events: <strong>{events.length}</strong>
				</p>
			</div>
		</Layout>
	);
}
