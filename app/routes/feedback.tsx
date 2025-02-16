import { Database } from "bun:sqlite";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { loadTitle, loadUser } from "../lib/serverFns";
import Layout from "../components/Layout";
import AnswerQuestion from "../components/AnswerQuestion";
import { createServerFn } from "@tanstack/start";
import { z } from "zod";

interface GetAnswer {
	answerId: number;
	answerText: string;
	score: number;
	feedback: string;
	nextSteps: string;
	questionId: number;
	questionText: string;
	loId: number;
	loName: string;
	loDescription: string;
	chapterId: number;
}

const loadAnswer = createServerFn({ method: "GET" })
	.validator((data: number) => data)
	.handler(async ({ data: answerId }) => {
		const db = new Database("data/aiteacher.db", { strict: true });
		db.exec("PRAGMA journal_mode = WAL;");
		const sql = [
			"SELECT a.rowid answerId, a.text answerText, a.score, a.feedback, a.nextSteps,",
			"q.rowid questionId, q.text questionText,",
			"lo.rowid loId, lo.name loName, lo.description loDescription, lo.chapterId",
			"FROM answers a",
			"JOIN questions q ON a.questionId = q.rowid",
			"JOIN learningObjectives lo on q.loId = lo.rowid",
			"WHERE a.rowid = :answerId and a.userId = 1",
		].join(" ");
		const data = db
			.query<GetAnswer, { answerId: number }>(sql)
			.get({ answerId });
		if (!data) {
			console.error("Answer not found");
			return null;
		}
		return {
			answerId: data.answerId,
			text: data.answerText,
			loName: data.loName,
			questionText: data.questionText,
			score: data.score,
			feedback: data.feedback,
			nextSteps: JSON.parse(data.nextSteps) as string[],
		};
	});

const qsSchema = z.object({ answerId: z.number() });
export const Route = createFileRoute("/feedback")({
	component: RouteComponent,
	validateSearch: (qs) => qsSchema.parse(qs),
	loaderDeps: (opts) => opts.search,
	loader: async ({ deps: { answerId } }) => {
		const chapterId = 1;
		const user = await loadUser();
		if (!user) throw redirect({ href: "/login" });
		const [title, answer] = await Promise.all([
			loadTitle({ data: chapterId }),
			loadAnswer({ data: answerId }),
		]);
		if (!title || !answer) {
			console.error("No title or answer found");
			throw redirect({ href: "/" });
		}
		return { user, title, answer };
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
				Chapter {state.title.chapterNum}: {state.title.chapterName}
			</h2>
			<div>Learning Objective: {state.answer.loName}</div>
			<div>Question: {state.answer.questionText}</div>
			<AnswerQuestion answer={state.answer} />
		</Layout>
	);
}
