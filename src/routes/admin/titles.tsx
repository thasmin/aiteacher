import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import Layout from "../../components/Layout";
import { useTRPC } from "../../trpc/react";

export const Route = createFileRoute("/admin/titles")({
	component: RouteComponent,
	loader: async ({ context: { queryClient, session, trpc } }) => {
		if (session?.role !== "admin") throw redirect({ to: "/" });
		await queryClient.ensureQueryData(trpc.titles.list.queryOptions());
	},
});

function RouteComponent() {
	const trpc = useTRPC();
	const titles = useSuspenseQuery(trpc.titles.list.queryOptions());
	return (
		<Layout>
			<div className="flex flex-col items-start mb-4">
				<h1 className="text-2xl mb-2">Titles</h1>

				<div className="flex gap-3">
					<Link
						to="/admin/title/new"
						className="rounded bg-gray-500 text-white px-4 py-2 hover:bg-gray-600"
					>
						Create Legacy Title
					</Link>
					<Link
						to="/admin/title/new-alu"
						className="rounded bg-blue-500 text-white px-4 py-2 hover:bg-blue-600"
					>
						Create ALU Title
					</Link>
				</div>

				<ol className="flex flex-col gap-2 mt-4 rounded-xl p-5 bg-gray-700">
					<h2 className="text-xl mb-2 text-white">Existing Titles</h2>
					{titles.data.map((title) => (
						<li key={title.id}>
							<Link
								to="/admin/title/$slug/edit"
								params={{ slug: title.slug }}
								className="text-blue-500 hover:underline"
								style={{ color: title.color || "#000" }}
							>
								{title.name}
							</Link>
						</li>
					))}
				</ol>
			</div>
		</Layout>
	);
}
