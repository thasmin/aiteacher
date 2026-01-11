import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	createFileRoute,
	Link,
	redirect,
	useNavigate,
} from "@tanstack/react-router";
import clsx from "clsx";
import { useState } from "react";
import * as z from "zod/v4";
import Layout from "../../components/Layout";
import { useToast } from "../../components/ToastContext";
import { useTRPC } from "../../trpc/react";

export const Route = createFileRoute("/admin/zones")({
	component: RouteComponent,
	validateSearch: z.object({
		title: z.string().optional(),
	}),
	loader: async ({ context: { queryClient, session, trpc } }) => {
		if (session?.role !== "admin") throw redirect({ to: "/" });
		await queryClient.ensureQueryData(trpc.titles.list.queryOptions());
	},
});

function RouteComponent() {
	const trpc = useTRPC();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const toast = useToast();

	const { title: titleSlug } = Route.useSearch();
	const titlesQuery = useQuery(trpc.titles.list.queryOptions());

	// Find title by slug
	const aluTitles =
		titlesQuery.data?.filter((t) => t.contentModel === "alu") ?? [];
	const selectedTitle = titleSlug
		? aluTitles.find((t) => t.slug === titleSlug)
		: null;
	const selectedTitleId = selectedTitle?.id ?? null;

	// Track which zones are generating ALUs
	const [generatingZones, setGeneratingZones] = useState<Set<string>>(
		new Set(),
	);

	const zonesQuery = useQuery({
		...trpc.admin.listZones.queryOptions({ titleId: selectedTitleId ?? 0 }),
		enabled: selectedTitleId !== null,
	});

	const generateZonesMutation = useMutation(
		trpc.admin.generateZones.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({
					queryKey: trpc.admin.listZones.queryKey({
						titleId: selectedTitleId!,
					}),
				});
				toast.show("Zones generated successfully!", { type: "success" });
			},
			onError: (error) => {
				console.error("Failed to generate zones:", error);
				toast.show(`Failed to generate zones: ${error.message}`, {
					type: "error",
				});
			},
		}),
	);

	const generateAllAlusMutation = useMutation(
		trpc.admin.generateAllAlus.mutationOptions({
			onSuccess: (data, variables) => {
				setGeneratingZones((prev) => {
					const next = new Set(prev);
					next.delete(variables.zoneSlug);
					return next;
				});
				queryClient.invalidateQueries({
					queryKey: trpc.admin.listZones.queryKey({
						titleId: selectedTitleId!,
					}),
				});
				toast.show(`Generated ${data.aluCount} ALUs successfully!`, {
					type: "success",
				});
			},
			onError: (error, variables) => {
				setGeneratingZones((prev) => {
					const next = new Set(prev);
					next.delete(variables.zoneSlug);
					return next;
				});
				console.error("Failed to generate ALUs:", error);
				toast.show(`Failed to generate ALUs: ${error.message}`, {
					type: "error",
				});
			},
		}),
	);

	const handleSelectTitle = (slug: string) => {
		navigate({
			to: "/admin/zones",
			search: { title: slug },
			replace: true,
		});
	};

	const handleGenerateZones = () => {
		if (!selectedTitleId) return;
		generateZonesMutation.mutate({ titleId: selectedTitleId });
	};

	const handleGenerateAlus = (zoneSlug: string) => {
		setGeneratingZones((prev) => new Set(prev).add(zoneSlug));
		generateAllAlusMutation.mutate({ zoneSlug });
	};

	const handleGenerateAllAlus = () => {
		const zones = zonesQuery.data ?? [];
		const zonesWithShells = zones.filter((z) => z.shellCount > 0);
		for (const zone of zonesWithShells) {
			handleGenerateAlus(zone.slug);
		}
	};

	const zones = zonesQuery.data ?? [];
	const zonesNeedingContent = zones.filter((z) => z.shellCount > 0);
	const isGeneratingAny = generatingZones.size > 0;

	return (
		<Layout title="Zones Management" backTo="/admin/titles">
			<div className="max-w-4xl mx-auto">
				<h1 className="text-2xl font-bold mb-6">Zones Management</h1>

				{/* Title Selection */}
				<div className="mb-6">
					<label className="block text-sm font-medium text-gray-700 mb-2">
						Select Title (ALU Content Model Only)
					</label>
					<div className="flex gap-4 flex-wrap">
						{aluTitles.map((title) => (
							<button
								key={title.id}
								type="button"
								onClick={() => handleSelectTitle(title.slug)}
								className={clsx(
									"px-4 py-2 rounded-lg border-2 transition-all",
									selectedTitle?.id === title.id
										? "border-sky-dark bg-sky-50"
										: "border-gray-200 hover:border-sky",
								)}
								style={{
									backgroundColor:
										selectedTitle?.id === title.id
											? `${title.color}20`
											: undefined,
								}}
							>
								{title.name}
							</button>
						))}

						{aluTitles.length === 0 && (
							<p className="text-gray-500">
								No titles with ALU content model found. Create a new title with
								ALU content model first.
							</p>
						)}
					</div>
				</div>

				{/* Zones List */}
				{selectedTitleId && (
					<div className="bg-white rounded-xl shadow p-6">
						<div className="flex items-center justify-between mb-4">
							<h2 className="text-lg font-semibold">
								Zones for {selectedTitle?.name}
							</h2>
							<div className="flex gap-2">
								{zones.length > 0 && zonesNeedingContent.length > 0 && (
									<button
										type="button"
										onClick={handleGenerateAllAlus}
										className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-all"
									>
										Generate Content for {zonesNeedingContent.length} zone
										{zonesNeedingContent.length !== 1 ? "s" : ""}
									</button>
								)}
								{!zones.length && (
									<button
										type="button"
										onClick={handleGenerateZones}
										disabled={generateZonesMutation.isPending}
										className="px-4 py-2 bg-sky-dark text-white rounded-lg hover:bg-sky-dark/90 disabled:opacity-50 transition-all"
									>
										{generateZonesMutation.isPending
											? "Generating..."
											: "Generate Zones with AI"}
									</button>
								)}
							</div>
						</div>

						{zonesQuery.isLoading && (
							<p className="text-gray-500">Loading zones...</p>
						)}

						{zones.length > 0 && (
							<div className="space-y-3">
								{zones.map((zone) => {
									const isGenerating = generatingZones.has(zone.slug);
									const hasShells = zone.shellCount > 0;

									return (
										<div
											key={zone.id}
											className={clsx(
												"p-4 border rounded-xl transition-all",
												isGenerating
													? "border-yellow-300 bg-yellow-50"
													: hasShells
														? "border-orange-200 bg-orange-50"
														: "border-gray-200 hover:border-sky",
											)}
										>
											<div className="flex items-center justify-between">
												<div>
													<h3 className="font-medium">
														Zone {zone.num}: {zone.name}
													</h3>
													<p className="text-sm text-gray-500">
														{zone.description}
													</p>
													<p className="text-xs text-gray-400 mt-1">
														{zone.completeAluCount} / {zone.aluCount} ALUs
														complete
														{zone.shellCount > 0 && (
															<span className="ml-2 text-orange-600">
																({zone.shellCount} shell
																{zone.shellCount !== 1 ? "s" : ""} need content)
															</span>
														)}
														{isGenerating && (
															<span className="ml-2 text-yellow-600">
																Generating...
															</span>
														)}
													</p>
												</div>
												<div className="flex gap-2">
													{hasShells && !isGenerating && (
														<button
															type="button"
															onClick={() => handleGenerateAlus(zone.slug)}
															className="px-3 py-1 text-sm bg-green-100 text-green-700 hover:bg-green-200 rounded-lg transition-all"
														>
															Generate Content
														</button>
													)}
													{zone.completeAluCount > 0 ? (
														<Link
															to="/admin/zones/$zoneSlug/alus"
															params={{ zoneSlug: zone.slug }}
															className="px-3 py-1 text-sm bg-gray-100 hover:bg-gray-200 rounded-lg transition-all"
														>
															View ALUs
														</Link>
													) : (
														<span className="px-3 py-1 text-sm bg-gray-100 text-gray-400 rounded-lg cursor-not-allowed">
															View ALUs
														</span>
													)}
												</div>
											</div>
										</div>
									);
								})}
							</div>
						)}

						{zones.length === 0 && !zonesQuery.isLoading && (
							<p className="text-gray-500 text-center py-8">
								No zones yet. Click "Generate Zones with AI" to create zones for
								this title.
							</p>
						)}
					</div>
				)}

				{!selectedTitleId && (
					<div className="bg-gray-50 rounded-xl p-8 text-center">
						<p className="text-gray-500">
							Select a title above to manage its zones.
						</p>
					</div>
				)}

				{isGeneratingAny && (
					<div className="mt-4 p-4 bg-yellow-50 border border-yellow-200 rounded-xl">
						<p className="text-sm text-yellow-800">
							Generating ALUs for {generatingZones.size} zone(s). This may take
							several minutes. You can navigate away - generation will continue
							in the background.
						</p>
					</div>
				)}
			</div>
		</Layout>
	);
}
