import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import clsx from "clsx";
import { useState } from "react";
import * as z from "zod/v4";
import Layout from "../../components/Layout";
import { useToast } from "../../components/ToastContext";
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
		)
	},
});

function RouteComponent() {
	const { zoneSlug } = Route.useParams();
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const toast = useToast();

	const [expandedAluId, setExpandedAluId] = useState<number | null>(null);

	const alusQuery = useQuery(trpc.admin.listAlus.queryOptions({ zoneSlug }));

	const aluDetailsQuery = useQuery({
		...trpc.admin.getAluDetails.queryOptions({ aluId: expandedAluId ?? 0 }),
		enabled: expandedAluId !== null,
	})

	const generateAllAlusMutation = useMutation(
		trpc.admin.generateAllAlus.mutationOptions({
			onSuccess: (data) => {
				queryClient.invalidateQueries({
					queryKey: trpc.admin.listAlus.queryKey({ zoneSlug }),
				});
				toast.show(`Generated ${data.aluCount} ALUs successfully!`, {
					type: "success",
				});
			},
			onError: (error) => {
				console.error("Failed to generate ALUs:", error);
				toast.show(`Failed to generate ALUs: ${error.message}`, {
					type: "error",
				});
			},
		}),
	);

	const zone = alusQuery.data?.zone;
	const alus = alusQuery.data?.alus ?? [];

	const handleGenerateAllAlus = () => {
		generateAllAlusMutation.mutate({ zoneSlug });
	};

	return (
		<Layout
			title={zone ? `ALUs for Zone ${zone.num}: ${zone.name}` : "ALUs"}
			backTo="/admin/zones"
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
								className="bg-white rounded-xl shadow border border-gray-200 overflow-hidden"
							>
								<button
									type="button"
									onClick={() =>
										setExpandedAluId(expandedAluId === alu.id ? null : alu.id)
									}
									className="w-full p-4 text-left hover:bg-gray-50 transition-all"
								>
									<div className="flex items-center justify-between">
										<div>
											<h3 className="font-medium">
												ALU {alu.num}: {alu.name}
											</h3>
											<p className="text-sm text-gray-500 mt-1">
												{alu.questionCount} questions, {alu.loCount} learning
												objectives
											</p>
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

								{expandedAluId === alu.id && aluDetailsQuery.data && (
									<div className="border-t border-gray-200 p-4 bg-gray-50">
										{/* Scenario */}
										<div className="mb-4">
											<h4 className="font-medium text-sm text-gray-700 mb-2">
												Scenario
											</h4>
											<div className="bg-white p-3 rounded-lg text-sm whitespace-pre-wrap">
												{aluDetailsQuery.data.alu.scenario}
											</div>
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
												(aluDetailsQuery.data.alu.keyLearningPoints as string[])
													.length > 0 && (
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
														<p className="font-medium mb-2">
															Q{q.num}: {q.text}
														</p>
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
						<p className="text-gray-500 mb-4">
							No ALUs in this zone yet. Click below to generate{" "}
							{zone?.suggestedAluCount || "all"} ALUs for this zone.
						</p>
						<button
							type="button"
							onClick={handleGenerateAllAlus}
							disabled={generateAllAlusMutation.isPending}
							className="px-6 py-3 bg-sky-dark text-white rounded-xl hover:bg-sky-dark/90 disabled:opacity-50 transition-all"
						>
							{generateAllAlusMutation.isPending
								? "Generating ALUs..."
								: `Generate ${zone?.suggestedAluCount || ""} ALUs`}
						</button>
						{generateAllAlusMutation.isPending && (
							<p className="text-sm text-gray-500 mt-4">
								This may take a few minutes. Please don't close this page.
							</p>
						)}
					</div>
				)}
			</div>
		</Layout>
	)
}
