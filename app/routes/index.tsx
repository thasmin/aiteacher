import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { Suspense } from "react";
import Layout from "../components/Layout";
import LoList from "../components/loList";
import { losQueryOptions, titleQueryOptions } from "../lib/queries";

export const Route = createFileRoute("/")({
	component: Home,
	loader: async ({ context: { queryClient, session } }) => {
		if (!session) throw redirect({ href: "/login" });
		await Promise.all([
			queryClient.ensureQueryData(losQueryOptions(session.chapterId)),
			queryClient.ensureQueryData(titleQueryOptions(session.chapterId)),
		]);
		return { session };
	},
});

function Home() {
	const { session } = Route.parentRoute.useLoaderData();
	const titleQuery = useSuspenseQuery(titleQueryOptions(session?.chapterId));
	const losQuery = useSuspenseQuery(losQueryOptions(session?.chapterId));
	if (!session) return null;
	console.log(losQuery.data);
	return (
		<Layout>
			<Suspense fallback={<div>Loading...</div>}>
				<h1>
					{titleQuery.data?.titleName} by {titleQuery.data?.author}
				</h1>
				<h2>
					Learning Objectives for Chapter {titleQuery.data?.chapterNum}:{" "}
					{titleQuery.data?.chapterName}
				</h2>
			</Suspense>
			<Suspense fallback={<div>Loading...</div>}>
				<LoList chapterId={session.chapterId} los={losQuery.data} />
			</Suspense>
		</Layout>
	);
}
