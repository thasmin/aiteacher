import { useQuery } from "@tanstack/react-query";
import {
	Link,
	Navigate,
	createFileRoute,
	redirect,
} from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import AssessmentLayout from "../components/AssessmentLayout";
import Layout from "../components/Layout";
import { getSession } from "../lib/auth";
import db from "../lib/db/db";
import { chapterQueryOptions } from "../lib/queries";

const loadLOs = createServerFn({ method: "GET" })
	.validator(z.object({ titleSlug: z.string(), chapterSlug: z.string() }))
	.handler(async ({ data: { titleSlug, chapterSlug } }) => {
		const session = await getSession();
		if (!session) return { status: "no-session", los: [] };

		const assessmentData = await db
			.selectFrom("chapters as c")
			.innerJoin("titles as t", "t.id", "c.titleId")
			.innerJoin("chapterAssessments as ca", (join) =>
				join
					.onRef("ca.chapterId", "=", "c.id")
					.on("ca.userId", "=", session.userId),
			)
			.select(["c.id as chapterId"])
			.where("c.slug", "=", chapterSlug)
			.where("t.slug", "=", titleSlug)
			.execute();
		if (!assessmentData[0]) return { status: "needs-assessment" };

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
			.leftJoin("latestEvaluations as e", (join) =>
				join.onRef("e.loId", "=", "lo.id").on("e.userId", "=", session.userId),
			)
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
	const { status, los } = losQuery.data ?? { status: "no-session", los: [] };

	if (!chapter)
		return (
			<Layout>
				<div className="animate-spin">loading...</div>
			</Layout>
		);

	const pageTitle = `Chapter ${chapter.chapterNum}: ${chapter.chapterName}`;

	if (status === "no-session") return <Navigate to="/login" />;

	if (status === "no-access")
		return (
			<Layout title={pageTitle}>
				<div className="text-center">
					<h1 className="text-2xl font-bold">No Access</h1>
					<p>You do not have access to this chapter.</p>
					<p>
						Please{" "}
						<Link to="/title/$slug" params={{ slug: titleSlug }}>
							go back
						</Link>{" "}
						and try again.
					</p>
				</div>
			</Layout>
		);

	if (status === "needs-assessment")
		return (
			<Layout title={`Chapter ${chapter.chapterNum}: ${chapter.chapterName}`}>
				<AssessmentLayout chapter={chapter} />
			</Layout>
		);

	if (status === "success") {
		const loSlug = los.find((lo) => lo.score === null || lo.score < 90)?.slug;
		if (!loSlug)
			return (
				<Layout title={pageTitle}>
					<div className="text-center">
						<h1 className="text-2xl font-bold">Already finished.</h1>
						<p>You've already learned everything in this chapter</p>
						<p>
							Please{" "}
							<Link to="/title/$slug" params={{ slug: titleSlug }}>
								go back
							</Link>{" "}
							and choose another chapter to study.
						</p>
					</div>
				</Layout>
			);
		return (
			<Navigate
				to="/title/$titleSlug/chapter/$chapterSlug/lesson/$loSlug"
				params={{ titleSlug, chapterSlug, loSlug }}
			/>
		);
	}
}
