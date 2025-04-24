import { useSuspenseQuery } from "@tanstack/react-query";
import { Navigate, createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { Suspense } from "react";
import { z } from "zod";
import Layout from "../components/Layout";
import LoList from "../components/loList";
import { numericIdSchema } from "../lib/apiHelpers";
import { getSession } from "../lib/auth";
import db from "../lib/db/db";
import { chapterQueryOptions } from "../lib/queries";

interface IndexData {
	loId: number;
	loName: string;
	loDescription: string;
	score: number | null;
	hasAccess: boolean;
}
const loadLOs = createServerFn({ method: "GET" })
	.validator(z.object({ chapterId: z.number() }))
	.handler(async (ctx) => {
		const session = await getSession();
		if (!session) return { status: "no-session", los: [] };

		// First get the most recent evaluations for each learning objective
		const evalsSubquery = db
			.selectFrom("evaluations")
			.select(["id", "loId", "score"])
			.where("userId", "=", session.userId)
			.orderBy("loId")
			.orderBy("id", "desc")
			.distinctOn("loId");

		const data = await db
			.selectFrom("chapters as c")
			.innerJoin("learningObjectives as lo", (join) =>
				join
					.onRef("lo.chapterId", "=", "c.id")
					.on("lo.userId", "=", session.userId),
			)
			.innerJoin("hasAccess as ha", (join) =>
				join
					.onRef("ha.chapterId", "=", "c.id")
					.on("ha.userId", "=", session.userId),
			)
			.leftJoin(evalsSubquery.as("e"), "e.loId", "lo.id")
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
	queryKey: ["los", chapterId],
	queryFn: () => loadLOs({ data: { chapterId: chapterId ?? -1 } }),
	enabled: !!chapterId,
});

export const Route = createFileRoute("/chapter/$chapterId")({
	component: RouteComponent,
	params: z.object({ chapterId: numericIdSchema }),
	loader: async ({
		context: { queryClient, session },
		params: { chapterId },
	}) => {
		if (!session) throw redirect({ href: "/login" });
		await Promise.all([
			queryClient.ensureQueryData(chapterQueryOptions(chapterId)),
			queryClient.ensureQueryData(losQueryOptions(chapterId)),
		]);
	},
});

function RouteComponent() {
	const { chapterId } = Route.useParams();
	const chapterQuery = useSuspenseQuery(chapterQueryOptions(chapterId));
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
					Learning Objectives for Chapter {chapterQuery.data?.chapterNum}:{" "}
					{chapterQuery.data?.chapterName}
				</h2>
				<LoList chapterId={chapterId} los={losQuery.data.los ?? []} />
			</Suspense>
		</Layout>
	);
}
