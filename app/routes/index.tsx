import { Database } from "bun:sqlite";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/start";
import { z } from "zod";
import Layout from "../components/Layout";
import LoList from "../components/loList";
import { loadTitle } from "../lib/serverFns";
import { Suspense } from "react";
import { getCookie } from "@tanstack/start/server";
import { getSession } from "../lib/utils";
import { useSuspenseQuery } from "@tanstack/react-query";

interface IndexData {
	loId: number;
	loName: string;
	loDescription: string;
	questionId: number | null;
	answerId: number | null;
	score: number | null;
}

const loadLOsArgs = z.object({
	chapterId: z.number(),
});

const loadLOs = createServerFn({ method: "GET" })
	.validator((data: unknown) => loadLOsArgs.parse(data))
	.handler(async (ctx) => {
		const session = getSession(getCookie("aitSession"));
		if (!session) return [];
		const db = new Database("data/aiteacher.db", { strict: true });
		db.exec("PRAGMA journal_mode = WAL;");
		let data: IndexData[] = [];
		data = db
			.query<IndexData, { chapterId: number; userId: number }>(
				`WITH scores AS (
    SELECT a.rowid answerId, questionId, loId, score FROM answers a JOIN questions q ON a.questionId = q.rowid
    GROUP BY a.questionId ORDER BY a.rowid DESC
  )
  SELECT lo.rowid loId, lo.name loName, lo.description loDescription, scores.questionId, scores.answerId, scores.score
    FROM chapters c
    JOIN learningObjectives lo on lo.chapterId = c.rowid
    LEFT JOIN scores ON scores.loId = lo.rowid
    WHERE chapterId = :chapterId AND lo.userId = :userId
    ORDER BY lo.rowid`,
			)
			.all({ chapterId: ctx.data.chapterId, userId: session.userId });
		return data.map((d) => ({
			rowid: d.loId,
			chapterId: ctx.data.chapterId,
			name: d.loName,
			description: d.loDescription,
			answerId: d.answerId,
			score: d.score,
		}));
	});

const titleQueryOptions = (chapterId: number) => ({
	queryKey: ["title", chapterId],
	queryFn: () => loadTitle({ data: chapterId }),
});
export const losQueryOptions = (chapterId: number) => ({
	queryKey: ["los", chapterId],
	queryFn: () => loadLOs({ data: { chapterId: chapterId } }),
});
export const Route = createFileRoute("/")({
	component: Home,
	loader: async ({ context: { queryClient, session } }) => {
		if (!session) throw redirect({ href: "/login" });
		queryClient.ensureQueryData(losQueryOptions(session.chapterId));
		queryClient.ensureQueryData(titleQueryOptions(session.chapterId));
		return { session };
	},
});

function Home() {
	const state = Route.useLoaderData();
	const titleQuery = useSuspenseQuery(
		titleQueryOptions(state.session.chapterId),
	);
	const losQuery = useSuspenseQuery(losQueryOptions(state.session.chapterId));

	return (
		<Layout>
			<Suspense fallback={<div>Loading...</div>}>
				<h1>
					{titleQuery.data?.titleName} by {titleQuery.data?.author}
				</h1>
				<h2>
					Learning Objectives for Chapter {titleQuery.data?.chapterNum}:{" "}
					{titleQuery.data?.chapterName}
				</h2>
				<LoList chapterId={state.session.chapterId} los={losQuery.data} />
			</Suspense>
		</Layout>
	);
}
