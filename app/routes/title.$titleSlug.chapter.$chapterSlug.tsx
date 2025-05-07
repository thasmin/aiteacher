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
	.validator(z.object({ chapterId: z.number() }))
	.handler(async (ctx) => {
		const session = await getSession();
		if (!session) return { status: "no-session", los: [] };

		const data = await db
			.selectFrom("chapters as c")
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
				"lo.id as loId",
				"lo.name as loName",
				"lo.description as loDescription",
				"e.score",
				"ha.hasAccess",
			])
			.where("c.id", "=", ctx.data.chapterId)
			.orderBy("lo.id")
			.orderBy("e.id", "desc")
			.execute();
		if (!data[0]) return { status: "needs-assessment" };
		if (!data[0].hasAccess) return { status: "no-access" };
		return {
			status: "success",
			los: data.map((d) => ({
				id: d.loId,
				chapterId: ctx.data.chapterId,
				name: d.loName,
				description: d.loDescription,
				score: d.score,
			})),
		};
	});

const losQueryOptions = (chapterId?: number) => ({
	queryKey: ["chapter", chapterId, "los"],
	queryFn: () => loadLOs({ data: { chapterId: chapterId ?? -1 } }),
	enabled: !!chapterId,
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
		const chapterId = await getChapterId({ data: { titleSlug, chapterSlug } });
		await Promise.all([
			queryClient.ensureQueryData(chapterQueryOptions(titleSlug, chapterSlug)),
			queryClient.ensureQueryData(losQueryOptions(chapterId)),
		]);
		return { chapterId };
	},
	component: RouteComponent,
});

function RouteComponent() {
	const { titleSlug, chapterSlug } = Route.useParams();
	const { chapterId } = Route.useLoaderData();
	const chapterQuery = useQuery(chapterQueryOptions(titleSlug, chapterSlug));
	const losQuery = useQuery(losQueryOptions(chapterId));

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
				<LoList chapterId={chapterId} los={losQuery.data?.los ?? []} />
			)}
		</Layout>
	);
}
