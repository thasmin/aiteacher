import { useQuery } from "@tanstack/react-query";
import {
	createFileRoute,
	Link,
	Navigate,
	redirect,
} from "@tanstack/react-router";
import { z } from "zod";
import AssessmentLayout from "../../components/AssessmentLayout";
import Layout from "../../components/Layout";
import LoadingModal from "../../components/LoadingModal";
import { useTRPC } from "../../trpc/react";

export const Route = createFileRoute(
	"/certification/$titleSlug/chapter/$chapterSlug_/",
)({
	params: z.object({
		titleSlug: z.string(),
		chapterSlug: z.string(),
	}),
	loader: async ({
		context: { queryClient, session, trpc },
		params: { titleSlug, chapterSlug },
		location,
	}) => {
		if (!session)
			throw redirect({ to: "/login", search: { back: location.pathname } });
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
				<LoadingModal show={true} />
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
					<p>Please go back and try again.</p>
					<Link
						className="block rounded-xl bg-[#165DFB] text-white p-2 mt-2 mx-auto w-full max-w-xs sm:max-w-sm"
						to="/certification/$slug/progress"
						params={{ slug: titleSlug }}
					>
						Go back
					</Link>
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
						<p>Please go back and try again.</p>
						<Link
							className="block rounded-xl bg-[#165DFB] text-white p-2 mt-2 mx-auto w-full max-w-xs sm:max-w-sm"
							to="/certification/$slug/progress"
							params={{ slug: titleSlug }}
						>
							Go back
						</Link>
					</div>
				</Layout>
			);
		return (
			<Navigate
				to="/certification/$titleSlug/chapter/$chapterSlug/lesson/$loSlug"
				params={{ titleSlug, chapterSlug, loSlug }}
			/>
		);
	}
}
