import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { sql } from "bun";
import { Suspense } from "react";
import Layout from "../components/Layout";
import { getUserSubscription } from "../lib/db/subscription";
import { titleQueryOptions } from "../lib/queries";
import {
	createBillingPortalUrl,
	syncSubscription,
} from "../lib/stripeServerFns";
import { getSession, getUser } from "../lib/utils";

interface AssessmentData {
	chapter_id: number;
	chapter_name: string;
	chapter_num: number;
	ca_id: number;
	score: number;
}
const loadAssessments = createServerFn({ method: "GET" }).handler(async () => {
	const session = await getSession(getCookie("aitSession"));
	if (!session) return [];
	const assessments: AssessmentData[] = await sql`
		SELECT c.id chapter_id, c.name chapter_name, c.num chapter_num,
			ca.id ca_id, ca.score score
		FROM chapters c LEFT JOIN chapter_assessments ca ON ca.chapter_id = c.id
		WHERE c.title_id = ${session.titleId} ORDER BY c.num
	`;
	return assessments.map((a) => ({
		chapterId: a.chapter_id,
		chapterName: a.chapter_name,
		chapterNum: a.chapter_num,
		caId: a.ca_id,
		score: a.score,
	}));
});

const assessemntsQueryOptions = (titleId?: number) => ({
	queryKey: ["title", titleId, "assessments"],
	queryFn: () => loadAssessments(),
	enabled: !!titleId,
});

const loadSubscriptionFromDb = createServerFn({ method: "GET" }).handler(
	async () => {
		const user = await getUser(getCookie("aitSession"));
		if (!user) return null;
		return getUserSubscription(user.id);
	},
);

const subscriptionQueryOptions = {
	queryKey: ["subscription", "db"],
	queryFn: () => loadSubscriptionFromDb(),
};

export const Route = createFileRoute("/")({
	component: Home,
	loader: async ({ context: { queryClient, session } }) => {
		if (!session) throw redirect({ href: "/login" });
		await Promise.all([
			queryClient.ensureQueryData(titleQueryOptions(session.chapterId)),
			queryClient.ensureQueryData(assessemntsQueryOptions(session.titleId)),
			queryClient.ensureQueryData(subscriptionQueryOptions),
		]);
		return { session };
	},
});

function Home() {
	const { session } = Route.parentRoute.useLoaderData();
	const titleQuery = useSuspenseQuery(titleQueryOptions(session?.chapterId));
	const assessmentsQuery = useSuspenseQuery(
		assessemntsQueryOptions(session?.titleId),
	);
	const subscriptionQuery = useSuspenseQuery(subscriptionQueryOptions);

	if (!session) return null;

	const handleSyncSubscription = async () => {
		await syncSubscription();
		subscriptionQuery.refetch();
	};

	const handleManageSubscription = async () => {
		const result = await createBillingPortalUrl();
		if (result.success && result.url) {
			window.open(result.url, "_blank");
		} else {
			alert(`Error: ${result.error || "Could not create billing portal URL"}`);
		}
	};

	return (
		<Layout>
			<Suspense fallback={<div>Loading...</div>}>
				<h1>
					{titleQuery.data?.titleName} by {titleQuery.data?.author}
				</h1>
			</Suspense>
			<Suspense fallback={<div>Loading...</div>}>
				<p>
					Each chapter starts with a question for you to show what you know.
					We'll create lessons to round out your knowledge.
				</p>

				<table className="border [&_td]:p-1 [&_th]:p-1">
					<thead>
						<tr className="border-b">
							<th colSpan={2}>Chapter</th>
							<th>Score</th>
						</tr>
					</thead>
					<tbody>
						{assessmentsQuery.data.map((a, index) => (
							<tr
								key={a.chapterId}
								className={index % 2 === 0 ? "bg-blue-100" : ""}
							>
								<td>{a.chapterNum}</td>
								<td>{a.chapterName}</td>
								<td>
									{a.score ? (
										<Link
											to="/chapter/$chapterId"
											params={{ chapterId: a.chapterId }}
										>
											<button type="button" className="border rounded p-1">
												Study - {a.score}
											</button>
										</Link>
									) : (
										<Link
											to="/assessment/$chapterId"
											params={{ chapterId: a.chapterId }}
										>
											<button type="button" className="border rounded p-1">
												Get started
											</button>
										</Link>
									)}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</Suspense>

			<Suspense fallback={<div>Loading subscription info...</div>}>
				<div className="mt-8 border p-4 rounded">
					<h2 className="text-xl font-bold mb-2">Subscription Status</h2>
					{subscriptionQuery.data &&
					subscriptionQuery.data.status === "active" ? (
						<div>
							<div className="flex items-center mb-2">
								<span className="inline-block w-3 h-3 bg-green-500 rounded-full mr-2" />
								<span className="font-medium">Active Subscription</span>
							</div>

							<div className="mb-4">
								<p>
									<strong>Plan:</strong> {subscriptionQuery.data.planType}
								</p>
								<p>
									<strong>Status:</strong> {subscriptionQuery.data.status}
								</p>
								<p>
									<strong>Renews:</strong>{" "}
									{new Date(
										subscriptionQuery.data.currentPeriodEnd,
									).toLocaleDateString()}
								</p>
							</div>

							<button
								type="button"
								onClick={handleManageSubscription}
								className="inline-block bg-blue-500 text-white px-4 py-2 rounded hover:bg-blue-600 mr-2"
							>
								Manage Subscription
							</button>
							<button
								type="button"
								onClick={handleSyncSubscription}
								className="inline-block bg-gray-200 px-4 py-2 rounded hover:bg-gray-300"
							>
								Refresh Data
							</button>
						</div>
					) : (
						<div>
							<div className="flex items-center mb-4">
								<span className="inline-block w-3 h-3 bg-gray-300 rounded-full mr-2" />
								<span className="font-medium">No Active Subscription</span>
							</div>
							<p className="mb-4">
								Subscribe to unlock premium features and content.
							</p>
							<button
								type="button"
								onClick={handleSyncSubscription}
								className="mr-4 bg-gray-200 px-4 py-2 rounded hover:bg-gray-300"
							>
								Refresh Subscription Status
							</button>
						</div>
					)}
				</div>
			</Suspense>
		</Layout>
	);
}
