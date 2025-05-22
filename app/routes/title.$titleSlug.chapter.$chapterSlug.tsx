import { useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import AssessmentLayout from "../components/AssessmentLayout";
import Layout from "../components/Layout";
import LoList from "../components/loList";
import { getSession } from "../lib/auth";
import db from "../lib/db/db";
import { chapterQueryOptions } from "../lib/queries";

const loadLOs = createServerFn({ method: "GET" })
	.validator(z.object({ titleSlug: z.string(), chapterSlug: z.string() }))
	.handler(async ({ data: { titleSlug, chapterSlug } }) => {
		const session = await getSession();
		if (!session) return { status: "no-session", los: [] };

		const data = await db
			.selectFrom("chapters as c")
			.innerJoin("titles as t", "t.id", "c.titleId")
			.innerJoin("learningObjectives as lo", (join) =>
				join.onRef("lo.chapterId", "=", "c.id"),
			)
			.innerJoin("hasAccess as ha", (join) =>
				join
					.onRef("ha.chapterId", "=", "c.id")
					.on("ha.userId", "=", session.userId),
			)
			.leftJoin("latestEvaluations as e", "e.loId", "lo.id")
			.select([
				"c.id as chapterId",
				"lo.id as loId",
				"lo.slug as loSlug",
				"lo.name as loName",
				"lo.description as loDescription",
				"e.score",
				"ha.hasAccess",
			])
			.where("c.slug", "=", chapterSlug)
			.where("t.slug", "=", titleSlug)
			.orderBy("lo.id")
			.orderBy("e.id", "desc")
			.execute();
		if (!data[0]) return { status: "needs-assessment" };
		if (!data[0].hasAccess) return { status: "no-access" };
		return {
			status: "success",
			los: data.map((d) => ({
				id: d.loId,
				slug: d.loSlug,
				chapterId: d.chapterId,
				name: d.loName,
				description: d.loDescription,
				score: d.score,
			})),
		};
	});

const losQueryOptions = (titleSlug: string, chapterSlug: string) => ({
	queryKey: ["title", titleSlug, "chapter", chapterSlug, "los"],
	queryFn: () => loadLOs({ data: { titleSlug, chapterSlug } }),
});

const getChapterId = createServerFn({ method: "GET" })
	.validator(
		z.object({
			titleSlug: z.string(),
			chapterSlug: z.string(),
		}),
	)
	.handler(async ({ data }) => {
		return db
			.selectFrom("chapters as c")
			.innerJoin("titles as t", "t.id", "c.titleId")
			.where("t.slug", "=", data.titleSlug)
			.where("c.slug", "=", data.chapterSlug)
			.select(["c.id"])
			.executeTakeFirstOrThrow()
			.then((c) => c.id);
	});

export const Route = createFileRoute("/title/$titleSlug/chapter/$chapterSlug")({
	params: z.object({
		titleSlug: z.string(),
		chapterSlug: z.string(),
	}),
	loader: async ({
		context: { queryClient, session },
		params: { titleSlug, chapterSlug },
	}) => {
		if (!session) throw redirect({ href: "/login" });
		await Promise.all([
			queryClient.ensureQueryData(chapterQueryOptions(titleSlug, chapterSlug)),
			queryClient.ensureQueryData(losQueryOptions(titleSlug, chapterSlug)),
		]);
	},
	component: RouteComponent,
});

function RouteComponent() {
	const { titleSlug, chapterSlug } = Route.useParams();
	const chapterQuery = useQuery(chapterQueryOptions(titleSlug, chapterSlug));
	const losQuery = useQuery(losQueryOptions(titleSlug, chapterSlug));

	const chapter = chapterQuery.data;

	if (!chapter)
		return (
			<Layout>
				<div className="animate-spin">loading...</div>
			</Layout>
		);

	return (
		<Layout title={`Chapter ${chapter.chapterNum}: ${chapter.chapterName}`}>
			{!chapter.score && <AssessmentLayout chapter={chapter} />}
			{chapter.score && (
				<LoList
					titleSlug={titleSlug}
					chapterSlug={chapterSlug}
					los={losQuery.data?.los ?? []}
				/>
			)}
		</Layout>
	);
}
