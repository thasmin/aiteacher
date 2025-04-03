import {
	useMutation,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { sql } from "bun";
import clsx from "clsx";
import { z } from "zod";
import Layout from "../components/Layout";
import { getUser } from "../lib/utils";

interface Chapter {
	id: number;
	name: string;
	author: string;
	chapter_id: number;
	chapter_name: string;
	chapter_num: number;
}
interface Title {
	id: number;
	name: string;
	author: string;
	chapters: { id: number; name: string; num: number }[];
}

const loadTitlesAndChapters = createServerFn({ method: "GET" }).handler(
	async () => {
		const chapters = (await sql`
		SELECT t.id id, t.name name, author, c.id chapter_id, c.name chapter_name, c.num chapter_num
		FROM titles t JOIN chapters c ON t.id = c.title_id
		ORDER BY t.name, c.num
	`) as Chapter[];
		return chapters.reduce((acc, c) => {
			const chapter = {
				id: c.chapter_id,
				name: c.chapter_name,
				num: c.chapter_num,
			};
			const title = acc.find((title) => title.id === c.id);
			if (!title) {
				acc.push({
					id: c.id,
					name: c.name,
					author: c.author,
					chapters: [chapter],
				});
			} else {
				title.chapters.push(chapter);
			}
			return acc;
		}, [] as Title[]);
	},
);

const titleQueryOptions = () => ({
	queryKey: ["titles", "chapters"],
	queryFn: () => loadTitlesAndChapters(),
});

export const Route = createFileRoute("/titles")({
	component: RouteComponent,
	loader: async ({ context: { queryClient } }) => {
		await queryClient.ensureQueryData(titleQueryOptions());
	},
});

const changeChapterFn = createServerFn({ method: "POST" })
	.validator(z.object({ chapterId: z.number() }))
	.handler(async ({ data: { chapterId } }) => {
		const sessionId = getCookie("aitSession");
		if (!sessionId) return { result: "error", error: "No sessionId cookie" };
		const user = await getUser(sessionId);
		if (!user) return { result: "error", error: "Not logged in" };
		await Promise.all([
			sql`UPDATE sessions SET chapter_id = ${chapterId} WHERE session_id = ${sessionId}`,
			sql`UPDATE users SET last_chapter_id = ${chapterId} WHERE id = ${user.id}`,
		]);
		return { result: "ok" };
	});

function RouteComponent() {
	const { session } = Route.parentRoute.useLoaderData();
	const titlesQuery = useSuspenseQuery(titleQueryOptions());
	const changeChapterServerFn = useServerFn(changeChapterFn);
	const queryClient = useQueryClient();
	const { mutate: changeChapter } = useMutation({
		mutationKey: ["changeChapter"],
		mutationFn: async (chapterId: number) => {
			await changeChapterServerFn({ data: { chapterId } });
			queryClient.invalidateQueries(titleQueryOptions());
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
								<li key={chapter.id} className="flex gap-2 items-center">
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
