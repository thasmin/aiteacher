import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import clsx from "clsx";
import * as z from "zod/v4";
import Layout from "../../components/Layout";
import { useTRPC } from "../../trpc/react";

export const Route = createFileRoute(
	"/certification/$titleSlug/zone/$zoneSlug_/",
)({
	component: RouteComponent,
	params: z.object({
		titleSlug: z.string(),
		zoneSlug: z.string(),
	}),
	loader: async ({
		context: { queryClient, trpc, session },
		params: { titleSlug, zoneSlug },
		location,
	}) => {
		if (!session)
			throw redirect({ to: "/login", search: { back: location.pathname } });

		await queryClient.ensureQueryData(
			trpc.zones.detail.queryOptions({ titleSlug, zoneSlug }),
		);

		return { session };
	},
});

function RouteComponent() {
	const { titleSlug, zoneSlug } = Route.useParams();
	const trpc = useTRPC();

	const { data } = useQuery(
		trpc.zones.detail.queryOptions({ titleSlug, zoneSlug }),
	);

	if (!data) return null;

	const { zone, title, alus } = data;

	return (
		<Layout
			title={`Zone ${zone.num}: ${zone.name}`}
			backTo={`/certification/${titleSlug}`}
		>
			<div className="max-w-3xl mx-auto">
				<div className="mb-8">
					<p className="text-sm text-gray-500 mb-2">{title.name}</p>
					<h1 className="text-2xl font-bold mb-2">
						Zone {zone.num}: {zone.name}
					</h1>
					{zone.description && (
						<p className="text-gray-600">{zone.description}</p>
					)}
				</div>

				<div className="space-y-4">
					<h2 className="font-semibold text-lg">Learning Units</h2>

					{alus.map((alu) => (
						<Link
							key={alu.id}
							to="/certification/$titleSlug/zone/$zoneSlug/alu/$aluSlug"
							params={{
								titleSlug,
								zoneSlug,
								aluSlug: alu.slug,
							}}
							className={clsx(
								"block p-4 rounded-xl border transition-all hover:shadow-md",
								alu.isComplete
									? "bg-green-50 border-green-200"
									: alu.isStarted
										? "bg-amber-50 border-amber-200"
										: "bg-white border-gray-200 hover:border-sky",
							)}
						>
							<div className="flex items-center justify-between">
								<div>
									<span className="text-sm text-gray-500">ALU {alu.num}</span>
									<h3 className="font-medium">{alu.name}</h3>
								</div>
								<div className="flex items-center gap-2">
									{alu.isComplete && (
										<span className="text-green-600 text-sm font-medium flex items-center gap-1">
											<svg
												className="w-5 h-5"
												fill="none"
												viewBox="0 0 24 24"
												stroke="currentColor"
											>
												<path
													strokeLinecap="round"
													strokeLinejoin="round"
													strokeWidth={2}
													d="M5 13l4 4L19 7"
												/>
											</svg>
											Complete
										</span>
									)}
									{alu.isStarted && !alu.isComplete && (
										<span className="text-amber-600 text-sm font-medium">
											In Progress
										</span>
									)}
									<svg
										className="w-5 h-5 text-gray-400"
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
								</div>
							</div>
						</Link>
					))}

					{alus.length === 0 && (
						<p className="text-gray-500 text-center py-8">
							No learning units available in this zone yet.
						</p>
					)}
				</div>
			</div>
		</Layout>
	);
}
