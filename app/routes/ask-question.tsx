import { Database } from "bun:sqlite";
import { createFileRoute, redirect } from "@tanstack/react-router";
import Layout from "../components/Layout";
import { loadTitle, loadUser } from "../lib/serverFns";
import { boolean, z } from "zod";
import { createServerFn } from "@tanstack/start";
import getQuestion from "../lib/openai/getQuestion";
import AskQuestion from "../components/AskQuestion";

interface GetQuestion {
	loId: number;
	loName: string;
	loDescription: string;
	questionId: number | null;
	questionText: string | null;
	answerId: number | null;
	score: number | null;
	numLessons: number;
}

const loadLOArgs = z.object({
	loId: z.number(),
});
const loadLO = createServerFn({ method: "GET" })
	.validator((data: unknown) => loadLOArgs.parse(data))
	.handler(async (ctx) => {
		const db = new Database("data/aiteacher.db", { strict: true });
		db.exec("PRAGMA journal_mode = WAL;");
		const sql = [
			"SELECT lo.rowid loId, lo.name loName, lo.description loDescription,",
			"q.rowid questionId, q.text questionText, a.rowid answerId, a.score, ",
			"(SELECT COUNT(l.rowid) FROM lessons l WHERE l.answerId = a.rowid) numLessons",
			"FROM learningObjectives lo",
			"LEFT JOIN questions q ON lo.rowid = q.loId",
			"LEFT JOIN answers a ON q.rowid = a.questionId",
			"WHERE lo.rowid = :loId",
		].join(" ");
		const data = db
			.query<GetQuestion, { loId: number }>(sql)
			.get({ loId: ctx.data.loId });
		if (!data) {
			console.error("Learning objective not found");
			return { question: null, lo: null };
		}
		const lo = {
			rowid: data.loId,
			name: data.loName,
			description: data.loDescription,
			answerId: data.answerId,
			score: data.score,
		};
		const question =
			data.questionId && data.questionText
				? { rowid: data.questionId, text: data.questionText }
				: await getQuestion(data.loId);
		return { question, lo };
	});

const qsSchema = z.object({ loId: z.number() });
export const Route = createFileRoute("/ask-question")({
	component: RouteComponent,
	validateSearch: (qs) => qsSchema.parse(qs),
	loaderDeps: (opts) => opts.search,
	loader: async ({ deps: { loId } }) => {
		const chapterId = 1;
		const user = await loadUser();
		if (!user) throw redirect({ href: "/login" });
		const [title, { question, lo }] = await Promise.all([
			loadTitle({ data: chapterId }),
			loadLO({ data: { loId } }),
		]);
		if (!title) throw redirect({ href: "/" });
		return { user, title, question, lo };
	},
});

function RouteComponent() {
	const state = Route.useLoaderData();
	return (
		<Layout user={state.user}>
			<h1>
				{state.title.titleName} by {state.title.author}
			</h1>
			<h2>
				Learning Objectives for Chapter {state.title.chapterNum}:{" "}
				{state.title.chapterName}
			</h2>
			<AskQuestion lo={state.lo} question={state.question} />
		</Layout>
	);
}
