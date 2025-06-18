import { createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import Layout from "../components/Layout";
import LoadingModal from "../components/LoadingModal";
import { getSession } from "../lib/auth";
import db from "../lib/db/db";

const getLastTitleSlug = createServerFn({ method: "GET" }).handler(async () => {
	const session = await getSession();
	if (!session) return null;
	const row = await db
		.selectFrom("latestTitles")
		.select("slug")
		.where("userId", "=", session.userId)
		.executeTakeFirst();
	if (!row) return null;
	return row.slug;
});

export const Route = createFileRoute("/todo")({
	component: RouteComponent,
	loader: async ({ context: { session } }) => {
		if (!session) throw redirect({ to: "/login" });
		const slug = await getLastTitleSlug();
		if (!slug) throw redirect({ to: "/titles" });
		throw redirect({ to: "/title/$slug/progress", params: { slug } });
	},
});

function RouteComponent() {
	return (
		<Layout title="Loading...">
			<LoadingModal show={true} />
		</Layout>
	);
}
