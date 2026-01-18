import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import Layout from "../components/Layout";
import { useTRPC } from "../trpc/react";

export const Route = createFileRoute("/certifications")({
	component: RouteComponent,
	loader: async ({ context: { queryClient, trpc } }) => {
		await queryClient.ensureQueryData(
			trpc.titles.listWithChapters.queryOptions(),
		);
	},
});

// Category colors matching the homepage
const CATEGORY_GRADIENTS: Record<
	string,
	{ from: string; to: string; accent: string }
> = {
	foundational: {
		from: "#16a34a", // green-600
		to: "#22c55e", // green-500
		accent: "#22c55e",
	},
	associate: {
		from: "#2563eb", // blue-600
		to: "#3b82f6", // blue-500
		accent: "#3b82f6",
	},
	professional: {
		from: "#9333ea", // purple-600
		to: "#a855f7", // purple-500
		accent: "#a855f7",
	},
	specialty: {
		from: "#ea580c", // orange-600
		to: "#f97316", // orange-500
		accent: "#f97316",
	},
};

const DEFAULT_GRADIENT = {
	from: "#0369a1", // sky-700
	to: "#0ea5e9", // sky-500
	accent: "#0ea5e9",
};

function getCategoryFromTags(tags: string[]): string | null {
	const lowerTags = tags.map((t) => t.toLowerCase());
	if (lowerTags.some((t) => t.includes("foundational"))) return "foundational";
	if (lowerTags.some((t) => t.includes("associate"))) return "associate";
	if (lowerTags.some((t) => t.includes("professional"))) return "professional";
	if (lowerTags.some((t) => t.includes("specialty"))) return "specialty";
	return null;
}

function RouteComponent() {
	const trpc = useTRPC();
	const titlesQuery = useQuery(trpc.titles.listWithChapters.queryOptions());

	return (
		<Layout title="Certifications">
			<div className="max-w-5xl mx-auto px-4">
				{titlesQuery.isLoading && (
					<div className="w-full text-center text-gray-500 py-12">
						<svg
							className="animate-spin h-8 w-8 text-sky-dark mx-auto"
							fill="none"
							viewBox="0 0 24 24"
						>
							<circle
								className="opacity-25"
								cx="12"
								cy="12"
								r="10"
								stroke="currentColor"
								strokeWidth="4"
							/>
							<path
								className="opacity-75"
								fill="currentColor"
								d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
							/>
						</svg>
					</div>
				)}

				<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
					{titlesQuery.data?.map((title) => {
						const category = getCategoryFromTags(title.tags);
						const gradient = category
							? CATEGORY_GRADIENTS[category]
							: DEFAULT_GRADIENT;

						return (
							<Link
								key={title.id}
								to="/certification/$slug"
								params={{ slug: title.slug }}
								viewTransition
								preload="intent"
								className="group flex flex-col h-[200px] bg-white rounded-3xl shadow-md overflow-hidden hover:shadow-xl transition-all duration-300 hover:scale-[1.02]"
								style={{
									viewTransitionName: `folder-title-${title.id}`,
								}}
							>
								{/* Header with gradient - grows to fill space */}
								<div
									className="flex-1 p-5 text-white flex flex-col justify-end"
									style={{
										background: `linear-gradient(to bottom right, ${gradient.from}, ${gradient.to})`,
									}}
								>
									<p className="text-xs uppercase tracking-wide font-medium text-white/80">
										{title.tags.join(" • ")}
									</p>
									<h3 className="font-bold text-lg mt-1">{title.name}</h3>
								</div>

								{/* Content - fixed height */}
								<div className="p-4 border-t border-gray-100">
									<div className="flex items-center justify-between">
										<span className="text-sm text-gray-600">
											{title.chapters.length} chapters
										</span>
										<span
											className="text-sm font-medium group-hover:translate-x-1 transition-transform inline-flex items-center gap-1"
											style={{ color: gradient.accent }}
										>
											View
											<svg
												className="w-4 h-4"
												fill="none"
												viewBox="0 0 24 24"
												stroke="currentColor"
											>
												<path
													strokeLinecap="round"
													strokeLinejoin="round"
													strokeWidth={2}
													d="M9 5l7 7-7 7"
												/>
											</svg>
										</span>
									</div>
								</div>
							</Link>
						);
					})}
				</div>
			</div>
		</Layout>
	);
}
