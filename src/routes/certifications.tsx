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
		<Layout title="Certifications" icons="titles">
			<div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6 md:gap-12 mb-10 px-4 sm:px-6 md:px-1">
				{titlesQuery.isLoading && (
					<div className="w-full text-center text-gray-500">Loading...</div>
				)}
				{titlesQuery.data?.map((title) => (
					<Link
						key={title.id}
						to="/certification/$slug"
						params={{ slug: title.slug }}
						viewTransition
						preload="intent"
						className="grid rounded-[1.5rem] p-2.5 shadow-lg w-full max-w-[240px] sm:max-w-none sm:w-auto md:w-[210px] h-[240px] md:h-[300px] mx-auto isolate hover:shadow-2xl transition-all duration-500 hover:rotate-2"
						style={{
							background: title.color,
							viewTransitionName: `folder-title-${title.id}`,
						}}
					>
						<div className="rounded-2xl border border-gray-200 bg-white">
							<div
								className="h-full"
								style={{ background: `${title.color}20` }}
							>
								<div className="h-full flex flex-col justify-end p-3 sm:p-4 gap-2 z-20">
									<p className="text-xs text-gray-500">
										{title.tags.join(", ")}
									</p>
									<p className="font-bold text-sm sm:text-base">{title.name}</p>
								</div>
								{title.chapters.map((chapter, index) => (
									<div
										key={index}
										className="col-start-1 row-start-1 rounded-2xl transition-all z-0"
										style={{ viewTransitionName: `chapter-${chapter.id}` }}
									/>
								))}
							</div>
						</div>
					</Link>
				))}
			</div>
		</Layout>
	);
}
