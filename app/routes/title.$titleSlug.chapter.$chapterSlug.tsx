import { useQuery } from "@tanstack/react-query";
import {
	Link,
	Navigate,
	createFileRoute,
	redirect,
} from "@tanstack/react-router";
import { z } from "zod";
import AssessmentLayout from "../components/AssessmentLayout";
import Layout from "../components/Layout";
import { useTRPC } from "../trpc/react";

export const Route = createFileRoute("/title/$titleSlug/chapter/$chapterSlug")({
	params: z.object({
		titleSlug: z.string(),
		chapterSlug: z.string(),
	}),
	loader: async ({
		context: { queryClient, session, trpc },
		params: { titleSlug, chapterSlug },
	}) => {
		if (!session) throw redirect({ href: "/login" });
		await Promise.all([
			queryClient.ensureQueryData(
				trpc.chapters.bySlug.queryOptions({ titleSlug, chapterSlug }),
			),
			queryClient.ensureQueryData(
				trpc.chapters.los.queryOptions({ titleSlug, chapterSlug }),
			),
		]);
	},
	component: RouteComponent,
});

function RouteComponent() {
	const trpc = useTRPC();
	const { titleSlug, chapterSlug } = Route.useParams();
	const chapterQuery = useQuery(
		trpc.chapters.bySlug.queryOptions({ titleSlug, chapterSlug }),
	);
	const losQuery = useQuery(
		trpc.chapters.los.queryOptions({ titleSlug, chapterSlug }),
	);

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
						<Link to="/title/$slug/progress" params={{ slug: titleSlug }}>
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
							<Link to="/title/$slug/progress" params={{ slug: titleSlug }}>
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
