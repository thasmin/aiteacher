import { Database } from "bun:sqlite";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/start";
import { z } from "zod";
import Layout from "../components/Layout";
import LoList from "../components/loList";
import { loadTitle } from "../lib/serverFns";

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
	userId: z.number().optional(),
});

const loadLOs = createServerFn({ method: "GET" })
	.validator((data: unknown) => loadLOsArgs.parse(data))
	.handler(async (ctx) => {
		if (!ctx.data?.userId) return [];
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
			.all({ chapterId: ctx.data.chapterId, userId: ctx.data.userId });
		return data.map((d) => ({
			rowid: d.loId,
			chapterId: ctx.data.chapterId,
			name: d.loName,
			description: d.loDescription,
			answerId: d.answerId,
			score: d.score,
		}));
	});

export const Route = createFileRoute("/")({
	component: Home,
	loader: async ({ context: { user } }) => {
		const chapterId = 1;
		if (!user) throw redirect({ href: "/login" });
		const [title, los] = await Promise.all([
			loadTitle({ data: chapterId }),
			loadLOs({ data: { chapterId, userId: user?.rowid } }),
		]);
		if (!title) throw redirect({ href: "/" });
		return { user, title, los };
	},
});

function Home() {
	const state = Route.useLoaderData();
	console.log("x", state);

	return (
		<Layout user={state.user}>
			<h1>
				{state.title?.titleName} by {state.title?.author}
			</h1>
			<h2>
				Learning Objectives for Chapter {state.title?.chapterNum}:{" "}
				{state.title?.chapterName}
			</h2>
			<LoList chapterId={state.title.chapterId} los={state.los} />
		</Layout>
	);
}
