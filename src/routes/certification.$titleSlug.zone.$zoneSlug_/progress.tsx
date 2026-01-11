import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import clsx from "clsx";
import * as z from "zod/v4";
import Layout from "../../components/Layout";
import { useTRPC } from "../../trpc/react";

export const Route = createFileRoute(
	"/certification/$titleSlug/zone/$zoneSlug_/progress",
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

		await Promise.all([
			queryClient.ensureQueryData(
				trpc.zones.detail.queryOptions({ titleSlug, zoneSlug }),
			),
			queryClient.ensureQueryData(
				trpc.alu.getProgress.queryOptions({ titleSlug }),
			),
		]);

		return { session };
	},
});

function KGSBar({ score }: { score: number }) {
	const getColor = (s: number) => {
		if (s < 0.3) return "bg-green-500";
		if (s < 0.5) return "bg-yellow-500";
		if (s < 0.7) return "bg-orange-500";
		return "bg-red-500";
	};

	const getLabel = (s: number) => {
		if (s < 0.3) return "Mastered";
		if (s < 0.5) return "Good";
		if (s < 0.7) return "Needs Work";
		return "Gap";
	};

	return (
		<div className="flex items-center gap-2">
			<div className="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden">
				<div
					className={clsx("h-full transition-all", getColor(score))}
					style={{ width: `${(1 - score) * 100}%` }}
				/>
			</div>
			<span
				className={clsx(
					"text-xs font-medium px-2 py-0.5 rounded",
					score < 0.3 && "bg-green-100 text-green-700",
					score >= 0.3 && score < 0.5 && "bg-yellow-100 text-yellow-700",
					score >= 0.5 && score < 0.7 && "bg-orange-100 text-orange-700",
					score >= 0.7 && "bg-red-100 text-red-700",
				)}
			>
				{getLabel(score)}
			</span>
		</div>
	);
}

function RouteComponent() {
	const { titleSlug, zoneSlug } = Route.useParams();
	const trpc = useTRPC();

	const zoneQuery = useQuery(
		trpc.zones.detail.queryOptions({ titleSlug, zoneSlug }),
	);

	const progressQuery = useQuery(
		trpc.alu.getProgress.queryOptions({ titleSlug }),
	);

	if (!zoneQuery.data || !progressQuery.data) return null;

	const { zone, title, alus } = zoneQuery.data;
	const { zones: allZones, kgsStats, loScores } = progressQuery.data;

	// Get current zone progress
	const currentZone = allZones.find((z) => z.slug === zoneSlug);

	// Get LO scores for ALUs in this zone
	const zoneAluIds = alus.map((a) => a.id);
	const zoneLOScores = loScores.filter((lo: (typeof loScores)[number]) =>
		zoneAluIds.includes(lo.aluId),
	);

	// Group LO scores by ALU
	const losByAlu = alus.map((alu) => ({
		alu,
		los: zoneLOScores.filter(
			(lo: (typeof loScores)[number]) => lo.aluId === alu.id,
		),
	}));

	return (
		<Layout
			title={`Zone ${zone.num} Progress`}
			backTo={`/certification/${titleSlug}/zone/${zoneSlug}`}
		>
			<div className="max-w-3xl mx-auto">
				{/* Header */}
				<div className="mb-8">
					<p className="text-sm text-gray-500">{title.name}</p>
					<h1 className="text-2xl font-bold">
						Zone {zone.num}: {zone.name} - Progress
					</h1>
				</div>

				{/* Overall Stats */}
				<div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
					<div className="bg-white rounded-xl p-4 shadow border border-gray-100">
						<div className="text-3xl font-bold text-sky-dark">
							{currentZone?.completedAlus ?? 0}/{currentZone?.totalAlus ?? 0}
						</div>
						<div className="text-sm text-gray-500">ALUs Completed</div>
					</div>
					<div className="bg-white rounded-xl p-4 shadow border border-gray-100">
						<div className="text-3xl font-bold text-green-600">
							{kgsStats.masteredCount}
						</div>
						<div className="text-sm text-gray-500">
							Learning Objectives Mastered
						</div>
					</div>
					<div className="bg-white rounded-xl p-4 shadow border border-gray-100">
						<div className="text-3xl font-bold text-orange-600">
							{kgsStats.gapCount}
						</div>
						<div className="text-sm text-gray-500">Knowledge Gaps</div>
					</div>
				</div>

				{/* Progress by ALU */}
				<div className="space-y-6">
					<h2 className="text-lg font-semibold">Knowledge Gap Scores by ALU</h2>

					{losByAlu.map(({ alu, los }) => (
						<div
							key={alu.id}
							className={clsx(
								"bg-white rounded-xl p-4 shadow border",
								alu.isComplete ? "border-green-200" : "border-gray-100",
							)}
						>
							<div className="flex items-center justify-between mb-3">
								<div>
									<h3 className="font-medium">
										ALU {alu.num}: {alu.name}
									</h3>
									<span
										className={clsx(
											"text-xs px-2 py-0.5 rounded",
											alu.isComplete
												? "bg-green-100 text-green-700"
												: alu.isStarted
													? "bg-amber-100 text-amber-700"
													: "bg-gray-100 text-gray-600",
										)}
									>
										{alu.isComplete
											? "Complete"
											: alu.isStarted
												? "In Progress"
												: "Not Started"}
									</span>
								</div>
								{!alu.isComplete && (
									<Link
										to="/certification/$titleSlug/zone/$zoneSlug/alu/$aluSlug"
										params={{ titleSlug, zoneSlug, aluSlug: alu.slug }}
										className="text-sm text-sky-dark hover:underline"
									>
										Continue
									</Link>
								)}
							</div>

							{los.length > 0 ? (
								<div className="space-y-3">
									{los.map((lo) => (
										<div key={lo.loId} className="text-sm">
											<div className="flex items-center justify-between mb-1">
												<span className="text-gray-700">{lo.loName}</span>
												<span className="text-xs text-gray-500">
													{lo.answerCount} answers
												</span>
											</div>
											<KGSBar score={lo.score} />
										</div>
									))}
								</div>
							) : (
								<p className="text-sm text-gray-400">
									No learning progress yet. Complete this ALU to track your
									knowledge gaps.
								</p>
							)}
						</div>
					))}
				</div>

				{/* Legend */}
				<div className="mt-8 p-4 bg-gray-50 rounded-xl">
					<h3 className="font-medium mb-3">Understanding Your Scores</h3>
					<div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
						<div className="flex items-center gap-2">
							<div className="w-3 h-3 bg-green-500 rounded-full" />
							<span>Mastered (&lt;0.3)</span>
						</div>
						<div className="flex items-center gap-2">
							<div className="w-3 h-3 bg-yellow-500 rounded-full" />
							<span>Good (0.3-0.5)</span>
						</div>
						<div className="flex items-center gap-2">
							<div className="w-3 h-3 bg-orange-500 rounded-full" />
							<span>Needs Work (0.5-0.7)</span>
						</div>
						<div className="flex items-center gap-2">
							<div className="w-3 h-3 bg-red-500 rounded-full" />
							<span>Gap (&gt;0.7)</span>
						</div>
					</div>
					<p className="mt-3 text-xs text-gray-500">
						Knowledge Gap Scores are calculated based on your answers,
						confidence level, and whether you viewed the lesson before
						answering. Lower scores indicate better mastery.
					</p>
				</div>
			</div>
		</Layout>
	);
}
