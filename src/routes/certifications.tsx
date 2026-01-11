// biome-ignore-all lint/correctness/noUnusedVariables: leaving commented purchase code temporarily
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import Layout from "../components/Layout";
import { useTRPC } from "../trpc/react";

export const Route = createFileRoute("/certifications")({
	component: RouteComponent,
	loader: async ({ context: { queryClient, session, trpc } }) => {
		await queryClient.ensureQueryData(
			trpc.titles.listWithChapters.queryOptions(),
		);
		return { session };
	},
});

function RouteComponent() {
	const trpc = useTRPC();
	const titlesQuery = useQuery(trpc.titles.listWithChapters.queryOptions());

	return (
		<Layout title="Certifications">
			<div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6 md:gap-12 mb-10 px-4 sm:px-6 md:px-1">
				{titlesQuery.isLoading && (
					<div className="w-full text-center text-gray-500">Loading...</div>
				)}
				{titlesQuery.data?.map((title) => {
					// For ALU titles, link to first zone; for legacy, link to title page
					const isAlu = title.contentModel === "alu";
					const firstZone = title.zones[0];

					// Skip ALU titles that don't have any zones with content
					if (isAlu && !firstZone) return null;

					return (
						<Link
							key={title.id}
							to={
								isAlu
									? "/certification/$titleSlug/zone/$zoneSlug"
									: "/certification/$slug"
							}
							params={
								isAlu
									? { titleSlug: title.slug, zoneSlug: firstZone.slug }
									: { slug: title.slug }
							}
							viewTransition
							preload="intent"
							className="rounded-3xl border border-[#EAEAEA] shadow-lg w-full max-w-[240px] sm:max-w-none sm:w-auto md:w-[210px] h-[240px] md:h-[300px] mx-auto hover:shadow-xl transition-all duration-300 hover:scale-105"
							style={{
								viewTransitionName: `folder-title-${title.id}`,
								background: `${title.color}50`,
							}}
						>
							<div className="h-full rounded-3xl p-4 flex flex-col justify-end gap-2">
								<p className="text-xs text-gray-600 uppercase tracking-wide font-medium">
									{title.tags.join(", ")}
								</p>
								<p className="font-bold text-sm sm:text-base text-gray-900">
									{title.name}
								</p>
								{isAlu && (
									<p className="text-xs text-gray-500">
										{title.zones.length} zone
										{title.zones.length !== 1 ? "s" : ""}
									</p>
								)}
							</div>
						</Link>
					);
				})}
			</div>
		</Layout>
	);
}
