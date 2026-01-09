import { useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import clsx from "clsx";
import { marked } from "marked";
import { useState } from "react";
import * as z from "zod/v4";
import Layout from "../../components/Layout";
import { useTRPC } from "../../trpc/react";

export const Route = createFileRoute("/admin/zones_/$zoneSlug/alus")({
	component: RouteComponent,
	params: z.object({
		zoneSlug: z.string(),
	}),
	loader: async ({ context: { queryClient, session, trpc }, params }) => {
		if (session?.role !== "admin") throw redirect({ to: "/" });
		await queryClient.ensureQueryData(
			trpc.admin.listAlus.queryOptions({ zoneSlug: params.zoneSlug }),
		);
	},
});

function RouteComponent() {
	const { zoneSlug } = Route.useParams();
	const trpc = useTRPC();

	const [expandedAluId, setExpandedAluId] = useState<number | null>(null);

	const alusQuery = useQuery(trpc.admin.listAlus.queryOptions({ zoneSlug }));

	const aluDetailsQuery = useQuery({
		...trpc.admin.getAluDetails.queryOptions({ aluId: expandedAluId ?? 0 }),
		enabled: expandedAluId !== null,
	});

	const zone = alusQuery.data?.zone;
	const alus = alusQuery.data?.alus ?? [];

	const backUrl = zone?.titleSlug
		? `/admin/zones?title=${zone.titleSlug}`
		: "/admin/zones";

	return (
		<Layout
			title={zone ? `ALUs for Zone ${zone.num}: ${zone.name}` : "ALUs"}
			backTo={backUrl as "/admin/zones"}
		>
			<div className="max-w-4xl mx-auto">
				{zone && (
					<div className="mb-6">
						<p className="text-sm text-gray-500">{zone.titleName}</p>
						<h1 className="text-2xl font-bold">
							Zone {zone.num}: {zone.name}
						</h1>
						<p className="text-gray-600">{zone.description}</p>
					</div>
				)}

				<div className="flex items-center justify-between mb-4">
					<h2 className="text-lg font-semibold">
						Atomic Learning Units ({alus.length}
						{zone?.suggestedAluCount ? ` / ${zone.suggestedAluCount}` : ""})
					</h2>
				</div>

				{alusQuery.isLoading && (
					<p className="text-gray-500">Loading ALUs...</p>
				)}

				{alus.length > 0 && (
					<div className="space-y-4">
						{alus.map((alu) => (
							<div
								key={alu.id}
								className={clsx(
									"bg-white rounded-xl shadow border overflow-hidden",
									alu.isShell
										? "border-orange-200 bg-orange-50"
										: "border-gray-200",
								)}
							>
								<button
									type="button"
									onClick={() =>
										setExpandedAluId(expandedAluId === alu.id ? null : alu.id)
									}
									className={clsx(
										"w-full p-4 text-left transition-all",
										alu.isShell ? "hover:bg-orange-100" : "hover:bg-gray-50",
									)}
								>
									<div className="flex items-center justify-between">
										<div>
											<h3 className="font-medium">
												ALU {alu.num}: {alu.name}
												{alu.isShell && (
													<span className="ml-2 text-xs px-2 py-0.5 bg-orange-200 text-orange-700 rounded">
														Shell
													</span>
												)}
											</h3>
											{alu.isShell ? (
												<p className="text-sm text-orange-600 mt-1">
													Shell - content not yet generated
												</p>
											) : (
												<p className="text-sm text-gray-500 mt-1">
													{alu.questionCount} questions, {alu.loCount} learning
													objectives
												</p>
											)}
										</div>
										<svg
											className={clsx(
												"w-5 h-5 text-gray-400 transition-transform",
												expandedAluId === alu.id && "rotate-180",
											)}
											fill="none"
											viewBox="0 0 24 24"
											stroke="currentColor"
										>
											<path
												strokeLinecap="round"
												strokeLinejoin="round"
												strokeWidth={2}
												d="M19 9l-7 7-7-7"
											/>
										</svg>
									</div>
								</button>

								{/* Shell details - show core concepts */}
								{expandedAluId === alu.id && alu.isShell && (
									<div className="border-t border-orange-200 p-4 bg-white">
										<h4 className="font-medium text-sm text-gray-700 mb-2">
											Core Concepts (will be used for content generation)
										</h4>
										<ul className="list-disc list-inside text-sm space-y-1">
											{alu.coreConcepts.map((concept, i) => (
												<li key={i} className="text-gray-700">
													{concept}
												</li>
											))}
										</ul>
									</div>
								)}

								{/* Full ALU details */}
								{expandedAluId === alu.id &&
									!alu.isShell &&
									aluDetailsQuery.data && (
										<div className="border-t border-gray-200 p-4 bg-gray-50">
											{/* Scenario */}
											<div className="mb-4">
												<h4 className="font-medium text-sm text-gray-700 mb-2">
													Scenario
												</h4>
												<div
													className="bg-white p-3 rounded-lg text-sm prose prose-sm max-w-none"
													dangerouslySetInnerHTML={{
														__html: marked.parse(
															aluDetailsQuery.data.alu.scenario ?? "",
														),
													}}
												/>
											</div>

											{/* Core Concepts & Key Learning Points */}
											<div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
												{/* Core Concepts */}
												{aluDetailsQuery.data.alu.coreConcepts &&
													(aluDetailsQuery.data.alu.coreConcepts as string[])
														.length > 0 && (
														<div>
															<h4 className="font-medium text-sm text-gray-700 mb-2">
																Core Concepts
															</h4>
															<div className="bg-white p-3 rounded-lg">
																<ul className="list-disc list-inside text-sm space-y-1">
																	{(
																		aluDetailsQuery.data.alu
																			.coreConcepts as string[]
																	).map((concept, i) => (
																		<li key={i} className="text-gray-700">
																			{concept}
																		</li>
																	))}
																</ul>
															</div>
														</div>
													)}

												{/* Key Learning Points */}
												{aluDetailsQuery.data.alu.keyLearningPoints &&
													(
														aluDetailsQuery.data.alu
															.keyLearningPoints as string[]
													).length > 0 && (
														<div>
															<h4 className="font-medium text-sm text-gray-700 mb-2">
																Key Learning Points
															</h4>
															<div className="bg-white p-3 rounded-lg">
																<ul className="list-disc list-inside text-sm space-y-1">
																	{(
																		aluDetailsQuery.data.alu
																			.keyLearningPoints as string[]
																	).map((point, i) => (
																		<li key={i} className="text-gray-700">
																			{point}
																		</li>
																	))}
																</ul>
															</div>
														</div>
													)}
											</div>

											{/* Learning Objectives */}
											<div className="mb-4">
												<h4 className="font-medium text-sm text-gray-700 mb-2">
													Learning Objectives (
													{aluDetailsQuery.data.learningObjectives.length})
												</h4>
												<div className="space-y-2">
													{aluDetailsQuery.data.learningObjectives.map((lo) => (
														<div
															key={lo.id}
															className="bg-white p-3 rounded-lg text-sm"
														>
															<span className="font-medium">{lo.name}</span>
															<p className="text-gray-600">{lo.description}</p>
															{lo.successCriteria &&
																(lo.successCriteria as string[]).length > 0 && (
																	<div className="mt-2">
																		<span className="text-xs font-medium text-gray-500">
																			Success Criteria:
																		</span>
																		<ul className="list-disc list-inside text-xs text-gray-600 mt-1">
																			{(lo.successCriteria as string[]).map(
																				(criterion, i) => (
																					<li key={i}>{criterion}</li>
																				),
																			)}
																		</ul>
																	</div>
																)}
														</div>
													))}
												</div>
											</div>

											{/* Questions */}
											<div>
												<h4 className="font-medium text-sm text-gray-700 mb-2">
													Questions ({aluDetailsQuery.data.questions.length})
												</h4>
												<div className="space-y-3">
													{aluDetailsQuery.data.questions.map((q) => (
														<div
															key={q.id}
															className="bg-white p-3 rounded-lg text-sm"
														>
															<p
																className="font-medium mb-2"
																dangerouslySetInnerHTML={{
																	__html: `Q${q.num}: ${marked.parse(
																		aluDetailsQuery.data.alu.scenario ?? "",
																	)}`,
																}}
															/>
															<div className="grid grid-cols-2 gap-2">
																{(q.options as string[]).map((opt, i) => (
																	<div
																		key={i}
																		className={clsx(
																			"p-2 rounded",
																			i === q.correctOption
																				? "bg-green-100 text-green-800"
																				: "bg-gray-100",
																		)}
																	>
																		{String.fromCharCode(65 + i)}. {opt}
																	</div>
																))}
															</div>
															{q.loWeights.length > 0 && (
																<p className="text-xs text-gray-500 mt-2">
																	LO weights:{" "}
																	{q.loWeights
																		.map(
																			(w) =>
																				`LO${aluDetailsQuery.data.learningObjectives.findIndex((lo) => lo.id === w.loId) + 1}: ${(w.weight * 100).toFixed(0)}%`,
																		)
																		.join(", ")}
																</p>
															)}
															{q.hint && (
																<div className="mt-2 p-2 bg-amber-50 rounded border border-amber-200">
																	<span className="text-xs font-medium text-amber-700">
																		Hint:{" "}
																	</span>
																	<span className="text-xs text-amber-600">
																		{q.hint}
																	</span>
																</div>
															)}
														</div>
													))}
												</div>
											</div>
										</div>
									)}
							</div>
						))}
					</div>
				)}

				{!alusQuery.isLoading && alus.length === 0 && (
					<div className="bg-gray-50 rounded-xl p-8 text-center">
						<p className="text-gray-500">
							No ALUs in this zone yet. Generate ALUs from the zones page.
						</p>
					</div>
				)}
			</div>
		</Layout>
	);
}
