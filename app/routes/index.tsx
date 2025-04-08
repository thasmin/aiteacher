import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { sql } from "bun";
import { Suspense } from "react";
import { z } from "zod";
import Layout from "../components/Layout";
import LoList from "../components/loList";
import { titleQueryOptions } from "../lib/queries";
import { getSession } from "../lib/utils";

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

interface IndexData {
	lo_id: number;
	lo_name: string;
	lo_description: string;
	score: number | null;
}
const loadLOsArgs = z.object({
	chapterId: z.number(),
});
const loadLOs = createServerFn({ method: "GET" })
	.validator(loadLOsArgs)
	.handler(async (ctx) => {
		const session = await getSession(getCookie("aitSession"));
		if (!session) return [];
		const data: IndexData[] = await sql`
	WITH evals AS (
		SELECT DISTINCT ON (lo_id) id, lo_id, score
		FROM evaluations WHERE user_id = ${session.userId} ORDER BY lo_id, id DESC
	)
  SELECT lo.id lo_id, lo.name lo_name, lo.description lo_description, e.score
    FROM chapters c
    JOIN learning_objectives lo on lo.chapter_id = c.id
		LEFT JOIN evals e ON e.lo_id = lo.id
    WHERE chapter_id = ${ctx.data.chapterId}
    ORDER BY lo.id, e.id DESC`;
		return data.map((d) => ({
			id: d.lo_id,
			chapterId: ctx.data.chapterId,
			name: d.lo_name,
			description: d.lo_description,
			score: d.score,
		}));
	});

const losQueryOptions = (chapterId?: number) => ({
	queryKey: ["los", chapterId],
	queryFn: () => loadLOs({ data: { chapterId: chapterId ?? -1 } }),
	enabled: !!chapterId,
});

export const Route = createFileRoute("/")({
	component: Home,
	loader: async ({ context: { queryClient, session } }) => {
		if (!session) throw redirect({ href: "/login" });
		await Promise.all([
			queryClient.ensureQueryData(losQueryOptions(session.chapterId)),
			queryClient.ensureQueryData(titleQueryOptions(session.chapterId)),
			queryClient.ensureQueryData(assessemntsQueryOptions(session.titleId)),
		]);
		return { session };
	},
});

function Home() {
	const { session } = Route.parentRoute.useLoaderData();
	const titleQuery = useSuspenseQuery(titleQueryOptions(session?.chapterId));
	const losQuery = useSuspenseQuery(losQueryOptions(session?.chapterId));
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
				<table className="border [&_td]:p-1 [&_th]:p-1">
					<thead>
						<tr className="border-b">
							<th colSpan={2}>Chapter</th>
							<th>Score</th>
						</tr>
						{assessmentsQuery.data.some((a) => a.score === null) && (
							<tr className="border-b">
								<td colSpan={3}>
									Let's find out what you need to learn.{" "}
									<Link to="/assessment">
										<button type="button" className="border rounded p-1">
											Start your initial assessment
										</button>
									</Link>
								</td>
							</tr>
						)}
					</thead>
					<tbody>
						{assessmentsQuery.data.map((a, index) => (
							<tr
								key={a.chapterId}
								className={index % 2 === 0 ? "bg-blue-100" : ""}
							>
								<td>{a.chapterNum}</td>
								<td>{a.chapterName}</td>
								<td>{a.score}</td>
							</tr>
						))}
					</tbody>
				</table>
			</Suspense>
			<Suspense fallback={<div>Loading...</div>}>
				<h2>
					Learning Objectives for Chapter {titleQuery.data?.chapterNum}:{" "}
					{titleQuery.data?.chapterName}
				</h2>
				<LoList chapterId={session.chapterId} los={losQuery.data} />
			</Suspense>
		</Layout>
	);
}
