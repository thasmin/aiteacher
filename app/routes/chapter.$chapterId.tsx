import { useSuspenseQuery } from "@tanstack/react-query";
import { Navigate, createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { sql } from "bun";
import { Suspense } from "react";
import { z } from "zod";
import Layout from "../components/Layout";
import LoList from "../components/loList";
import { titleQueryOptions } from "../lib/queries";
import { getSession } from "../lib/utils";

interface IndexData {
	lo_id: number;
	lo_name: string;
	lo_description: string;
	score: number | null;
	has_access: boolean;
}
const loadLOs = createServerFn({ method: "GET" })
	.validator(z.object({ chapterId: z.number() }))
	.handler(async (ctx) => {
		const session = await getSession(getCookie("aitSession"));
		if (!session) return { status: "no-session", los: [] };
		const data: IndexData[] = await sql`
	WITH evals AS (
		SELECT DISTINCT ON (lo_id) id, lo_id, score
		FROM evaluations WHERE user_id = ${session.userId} ORDER BY lo_id, id DESC
	)
  SELECT lo.id lo_id, lo.name lo_name, lo.description lo_description, e.score, ha.has_access
    FROM chapters c
    JOIN learning_objectives lo on lo.chapter_id = c.id AND lo.user_id = ${session.userId}
		JOIN has_access ha ON ha.chapter_id = c.id AND ha.user_id = ${session.userId}
		LEFT JOIN evals e ON e.lo_id = lo.id
    WHERE c.id = ${ctx.data.chapterId}
    ORDER BY lo.id, e.id DESC`;
		if (!data[0]) return { status: "needs-assessment" };
		if (!data[0].has_access) return { status: "no-access" };
		return {
			status: "success",
			los: data.map((d) => ({
				id: d.lo_id,
				chapterId: ctx.data.chapterId,
				name: d.lo_name,
				description: d.lo_description,
				score: d.score,
			})),
		};
	});

const losQueryOptions = (chapterId?: number) => ({
	queryKey: ["los", chapterId],
	queryFn: () => loadLOs({ data: { chapterId: chapterId ?? -1 } }),
	enabled: !!chapterId,
});

export const Route = createFileRoute("/chapter/$chapterId")({
	component: RouteComponent,
	params: z.object({ chapterId: z.string().regex(/^\d+$/).transform(Number) }),
	loader: async ({
		context: { queryClient, session },
		params: { chapterId },
	}) => {
		if (!session) throw redirect({ href: "/login" });
		await Promise.all([
			queryClient.ensureQueryData(titleQueryOptions(chapterId)),
			queryClient.ensureQueryData(losQueryOptions(session.chapterId)),
		]);
	},
});

function RouteComponent() {
	const { chapterId } = Route.useParams();
	const titleQuery = useSuspenseQuery(titleQueryOptions(chapterId));
	const losQuery = useSuspenseQuery({ ...losQueryOptions(chapterId) });

	if (losQuery.data?.status === "needs-assessment")
		return (
			<Navigate
				to="/assessment/$chapterId"
				params={{ chapterId: chapterId }}
				replace={true}
			/>
		);

	return (
		<Layout>
			<Suspense fallback={<div>Loading...</div>}>
				<h2>
					Learning Objectives for Chapter {titleQuery.data?.chapterNum}:{" "}
					{titleQuery.data?.chapterName}
				</h2>
				<LoList chapterId={chapterId} los={losQuery.data.los ?? []} />
			</Suspense>
		</Layout>
	);
}
