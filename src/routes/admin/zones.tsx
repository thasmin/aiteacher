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
		titleId: z.coerce.number().optional(),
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

	const { titleId } = Route.useSearch();
	const [selectedTitleId, setSelectedTitleId] = useState<number | null>(
		titleId ?? null,
	);

	const titlesQuery = useQuery(trpc.titles.list.queryOptions());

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
				toast.show(`Failed to generate zones: ${error.message}`, {
					type: "error",
				});
			},
		}),
	);

	const selectedTitle = titlesQuery.data?.find((t) => t.id === selectedTitleId);

	const handleSelectTitle = (id: number) => {
		setSelectedTitleId(id);
		navigate({
			to: "/admin/zones",
			search: { titleId: id },
			replace: true,
		});
	};

	const handleGenerateZones = () => {
		if (!selectedTitleId) return;
		generateZonesMutation.mutate({ titleId: selectedTitleId });
	};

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
						{titlesQuery.data
							?.filter((t) => t.contentModel === "alu")
							.map((title) => (
								<button
									key={title.id}
									type="button"
									onClick={() => handleSelectTitle(title.id)}
									className={clsx(
										"px-4 py-2 rounded-lg border-2 transition-all",
										selectedTitleId === title.id
											? "border-sky-dark bg-sky-50"
											: "border-gray-200 hover:border-sky",
									)}
									style={{
										backgroundColor:
											selectedTitleId === title.id
												? `${title.color}20`
												: undefined,
									}}
								>
									{title.name}
								</button>
							))}

						{titlesQuery.data?.filter((t) => t.contentModel === "alu")
							.length === 0 && (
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
							<button
								type="button"
								onClick={handleGenerateZones}
								disabled={generateZonesMutation.isPending}
								className="px-4 py-2 bg-sky-dark text-white rounded-lg hover:bg-sky-dark/90 disabled:opacity-50 transition-all"
							>
								{generateZonesMutation.isPending
									? "Generating..."
									: zonesQuery.data?.length
										? "Regenerate Zones"
										: "Generate Zones with AI"}
							</button>
						</div>

						{zonesQuery.isLoading && (
							<p className="text-gray-500">Loading zones...</p>
						)}

						{zonesQuery.data && zonesQuery.data.length > 0 && (
							<div className="space-y-3">
								{zonesQuery.data.map((zone) => (
									<div
										key={zone.id}
										className="p-4 border border-gray-200 rounded-xl hover:border-sky transition-all"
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
													{zone.aluCount} ALU(s)
												</p>
											</div>
											<Link
												to="/admin/zones/$zoneSlug/alus"
												params={{ zoneSlug: zone.slug }}
												className="px-3 py-1 text-sm bg-gray-100 hover:bg-gray-200 rounded-lg transition-all"
											>
												Manage ALUs
											</Link>
										</div>
									</div>
								))}
							</div>
						)}

						{zonesQuery.data && zonesQuery.data.length === 0 && (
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
			</div>
		</Layout>
	);
}
