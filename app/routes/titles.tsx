import { Database } from "bun:sqlite";
import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/start";
import { getCookie } from "@tanstack/start/server";
import clsx from "clsx";
import { z } from "zod";
import Layout from "../components/Layout";
import { getUser } from "../lib/utils";

interface Chapter {
	id: number;
	name: string;
	author: string;
	chapterId: number;
	chapterName: string;
	chapterNum: number;
}
interface Title {
	id: number;
	name: string;
	author: string;
	chapters: { id: number; name: string; num: number }[];
}

const loadTitles = createServerFn({ method: "GET" }).handler(async () => {
	const db = new Database("data/aiteacher.db", { strict: true });
	db.exec("PRAGMA journal_mode = WAL;");
	const chapters = db
		// biome-ignore lint/complexity/noBannedTypes: no params
		.query<Chapter, {}>(
			[
				"SELECT t.rowid id, t.name name, author, c.rowid chapterId, c.name chapterName, c.num chapterNum",
				"FROM titles t JOIN chapters c ON t.rowid = c.titleId",
				"ORDER BY t.name, c.num",
			].join(" "),
		)
		.all({});
	return chapters.reduce((acc, c) => {
		const chapter = { id: c.id, name: c.chapterName, num: c.chapterNum };
		const title = acc.find((title) => title.id === c.chapterId);
		if (!title) {
			acc.push({
				id: c.chapterId,
				name: c.name,
				author: c.author,
				chapters: [chapter],
			});
		} else {
			title.chapters.push(chapter);
		}
		return acc;
	}, [] as Title[]);
});

const titleQueryOptions = () => ({
	queryKey: ["titles"],
	queryFn: () => loadTitles(),
});

export const Route = createFileRoute("/titles")({
	component: RouteComponent,
	loader: async ({ context: { queryClient } }) => {
		queryClient.ensureQueryData(titleQueryOptions());
	},
});

const changeChapterFn = createServerFn({ method: "POST" })
	.validator(z.object({ chapterId: z.number() }))
	.handler(async ({ data: { chapterId } }) => {
		const db = new Database("data/aiteacher.db", { strict: true });
		db.exec("PRAGMA journal_mode = WAL;");
		const sessionId = getCookie("aitSession");
		if (!sessionId) return { result: "error", error: "No sessionId cookie" };
		const user = getUser(sessionId);
		if (!user) return { result: "error", error: "Not logged in" };
		db.exec("UPDATE sessions SET chapterId = ? WHERE sessionId = ?", [
			chapterId,
			sessionId,
		]);
		db.exec("UPDATE users SET lastChapterId = ? WHERE rowid = ?", [
			chapterId,
			user.rowid,
		]);
		return { result: "ok" };
	});

function RouteComponent() {
	const router = useRouter();
	const { session } = Route.parentRoute.useLoaderData();
	const titlesQuery = useSuspenseQuery(titleQueryOptions());
	const changeChapterServerFn = useServerFn(changeChapterFn);
	const { mutate: changeChapter } = useMutation({
		mutationKey: ["changeChapter"],
		mutationFn: async (chapterId: number) => {
			await changeChapterServerFn({ data: { chapterId } });
			await router.invalidate();
		},
	});
	return (
		<Layout>
			<h1>Titles</h1>
			<ol>
				{titlesQuery.data.map((title) => (
					<li key={title.id}>
						<h2>{title.name}</h2>
						<ol className="ml-5">
							{title.chapters.map((chapter) => (
								<li key={chapter.id}>
									{chapter.name}
									<button
										type="button"
										className={clsx(
											"rounded border p-1",
											session?.chapterId === chapter.id && "bg-blue-300",
										)}
										onClick={() => changeChapter(chapter.id)}
									>
										Change
									</button>
								</li>
							))}
						</ol>
					</li>
				))}
			</ol>
		</Layout>
	);
}
