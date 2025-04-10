import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { sql } from "bun";
import { Suspense } from "react";
import Layout from "../components/Layout";
import { getUserSubscription } from "../lib/db/subscription";
import { titleQueryOptions } from "../lib/queries";
import { getSession, getUser } from "../lib/utils";

interface AssessmentData {
	chapter_id: number;
	chapter_name: string;
	chapter_num: number;
	ca_id: number;
	score: number;
	has_access: boolean;
}
const loadAssessments = createServerFn({ method: "GET" }).handler(async () => {
	const session = await getSession(getCookie("aitSession"));
	if (!session) return [];
	const assessments: AssessmentData[] = await sql`
		SELECT c.id chapter_id, c.name chapter_name, c.num chapter_num, ca.id ca_id, ca.score score, acc.has_access
		FROM chapters c
		LEFT JOIN chapter_assessments ca ON ca.chapter_id = c.id AND ca.user_id = ${session.userId}
		JOIN has_access acc ON acc.chapter_id = c.id AND acc.user_id = ${session.userId}
		WHERE c.title_id = ${session.titleId}
	  ORDER BY c.num
	`;
	return assessments.map((a) => ({
		chapterId: a.chapter_id,
		chapterName: a.chapter_name,
		chapterNum: a.chapter_num,
		caId: a.ca_id,
		score: a.score,
		hasAccess: a.has_access,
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

export const Route = createFileRoute("/")({
	component: Home,
	loader: async ({ context: { queryClient, session } }) => {
		if (!session) throw redirect({ href: "/login" });
		await Promise.all([
			queryClient.ensureQueryData(titleQueryOptions(session.chapterId)),
			queryClient.ensureQueryData(assessemntsQueryOptions(session.titleId)),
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

	if (!session) return null;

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
												{a.hasAccess ? "Get started" : "Upgrade to unlock"}
											</button>
										</Link>
									)}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</Suspense>
		</Layout>
	);
}
