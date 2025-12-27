import {
	useMutation,
	useQuery,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import * as z from "zod/v4";
import DeleteLODialog from "../../components/DeleteLODialog";
import EditLODialog from "../../components/EditLODialog";
import Layout from "../../components/Layout";
import ShowDefaultsDialog from "../../components/ShowDefaultsDialog";
import { getSession } from "../../lib/auth";
import generateLOs from "../../lib/openai/generateLOs";
import { useTRPC } from "../../trpc/react";

const generateLOsFn = createServerFn({ method: "POST" })
	.inputValidator(z.object({ chapterId: z.number() }))
	.handler(async ({ data: { chapterId } }) => {
		const user = await getSession();
		if (user?.role !== "admin")
			throw new Error("cannot generate los: not admin");
		await generateLOs(chapterId);
		return { result: "ok" };
	});

export const Route = createFileRoute("/admin/los")({
	validateSearch: z.object({ titleId: z.number().optional() }),
	loader: async ({ context: { queryClient, session, trpc } }) => {
		await queryClient.ensureQueryData(trpc.titles.list.queryOptions());
		return { session };
	},
	component: RouteComponent,
});

function RouteComponent() {
	const navigate = Route.useNavigate();
	const titleId = Route.useSearch().titleId ?? -1;

	const trpc = useTRPC();
	const titles = useSuspenseQuery(trpc.titles.list.queryOptions());
	const chapters = useQuery(
		trpc.admin.loadChaptersWithLOs.queryOptions(
			{ titleId },
			{ enabled: titleId !== -1 },
		),
	);

	const queryClient = useQueryClient();

	const generateDefaultContentMutation = useMutation(
		trpc.admin.generateDefaultContent.mutationOptions({
			onSuccess: () =>
				queryClient.invalidateQueries(
					trpc.admin.loadChaptersWithLOs.queryOptions({ titleId }),
				),
		}),
	);

	const regenerateDefaultContentMutation = useMutation(
		trpc.admin.regenerateDefaultContent.mutationOptions({
			onSuccess: () =>
				queryClient.invalidateQueries(
					trpc.admin.loadChaptersWithLOs.queryOptions({ titleId }),
				),
		}),
	);

	const generateChapter0ContentMutation = useMutation(
		trpc.admin.generateChapter0Content.mutationOptions({
			onSuccess: () =>
				queryClient.invalidateQueries(
					trpc.admin.loadChaptersWithLOs.queryOptions({ titleId }),
				),
		}),
	);

	const createChapter0Mutation = useMutation(
		trpc.admin.createChapter0.mutationOptions({
			onSuccess: () =>
				queryClient.invalidateQueries(
					trpc.admin.loadChaptersWithLOs.queryOptions({ titleId }),
				),
		}),
	);

	const titleSlug = titles.data.find((t) => t.id === titleId)?.slug;
	const hasChapter0 = chapters.data?.some((c) => c.num === 0);

	const [deletingLO, setDeletingLO] = useState<{ id: number; name: string }>();
	const [editingLO, setEditingLO] = useState<{
		id?: number;
		chapterId?: number;
		name: string;
		description: string;
	} | null>(null);
	const [showingDefaultsLoId, setShowingDefaultsLoId] = useState<number | null>(
		null,
	);
	const handleAddLO = (chapterId: number) => {
		setEditingLO({ chapterId, name: "", description: "" });
	};

	const generateLOsMutation = useMutation({
		mutationFn: useServerFn(generateLOsFn),
		onSuccess: () =>
			queryClient.invalidateQueries(
				trpc.admin.loadChaptersWithLOs.queryOptions({ titleId }),
			),
	});
	const handleGenerateLO = (chapterId: number) => {
		generateLOsMutation.mutate({ data: { chapterId } });
	};

	return (
		<Layout>
			<EditLODialog
				lo={editingLO}
				onClose={() => setEditingLO(null)}
				onSave={() => {
					setEditingLO(null);
					queryClient.invalidateQueries(
						trpc.admin.loadChaptersWithLOs.queryOptions({ titleId }),
					);
				}}
			/>
			<DeleteLODialog
				lo={deletingLO}
				onClose={() => setDeletingLO(undefined)}
				onDelete={() => {
					setDeletingLO(undefined);
					queryClient.invalidateQueries(
						trpc.admin.loadChaptersWithLOs.queryOptions({ titleId }),
					);
				}}
			/>
			<ShowDefaultsDialog
				loId={showingDefaultsLoId}
				onClose={() => setShowingDefaultsLoId(null)}
			/>

			<div>Choose a title</div>
			<div className="flex gap-2 items-center">
				<select
					className="border rounded"
					value={titleId}
					onChange={(e) =>
						navigate({ search: { titleId: Number(e.target.value) } })
					}
					disabled={
						!!editingLO || !!deletingLO || generateLOsMutation.isPending
					}
				>
					<option value="">---</option>
					{titles.data.map((t) => (
						<option key={t.id} value={t.id}>
							{t.name}
						</option>
					))}
				</select>

				{titleId !== -1 && !hasChapter0 && (
					<button
						type="button"
						className="border rounded p-1 bg-purple-50"
						onClick={() => createChapter0Mutation.mutate({ titleId })}
						disabled={createChapter0Mutation.isPending}
					>
						{createChapter0Mutation.isPending ? "Adding..." : "Add Chapter 0"}
					</button>
				)}
			</div>

			<div className="flex flex-col gap-3 mt-2">
				{chapters.data?.map((c) => (
					<div key={c.id} className="border rounded p-1 flex flex-col gap-1">
						<div>
							{c.num}: {c.name}
							<button
								type="button"
								className="border rounded p-1 ml-2"
								onClick={() => handleAddLO(c.id)}
							>
								Add
							</button>
							{c.los.length === 0 && (
								<button
									type="button"
									className="border rounded p-1 ml-2"
									onClick={() => handleGenerateLO(c.id)}
								>
									{generateLOsMutation.isPending &&
									generateLOsMutation.variables.data.chapterId === c.id
										? "Generating..."
										: "Generate"}
								</button>
							)}
						</div>
						{c.los.map((lo) => (
							<div key={lo.id} className="flex gap-2 items-center ml-3">
								<button
									type="button"
									className="border rounded p-1"
									onClick={() => setEditingLO(lo)}
								>
									Edit
								</button>
								<button
									type="button"
									className="border rounded p-1"
									onClick={() => setDeletingLO(lo)}
								>
									Delete
								</button>
								{lo.defaultQuestionCount === 0 ? (
									<button
										type="button"
										className="border rounded p-1 bg-blue-50"
										onClick={() =>
											c.num === 0 && titleSlug
												? generateChapter0ContentMutation.mutate({
														titleSlug,
													})
												: generateDefaultContentMutation.mutate({ loId: lo.id })
										}
									>
										{(generateDefaultContentMutation.isPending &&
											generateDefaultContentMutation.variables?.loId ===
												lo.id) ||
										(generateChapter0ContentMutation.isPending && c.num === 0)
											? "Generating..."
											: "Generate"}
									</button>
								) : (
									<>
										<button
											type="button"
											className="border rounded p-1 bg-green-50"
											onClick={() => setShowingDefaultsLoId(lo.id)}
										>
											Show Defaults
										</button>
										<button
											type="button"
											className="border rounded p-1 bg-yellow-50"
											onClick={() =>
												c.num === 0 && titleSlug
													? generateChapter0ContentMutation.mutate({
															titleSlug,
														})
													: regenerateDefaultContentMutation.mutate({
															loId: lo.id,
														})
											}
										>
											{(regenerateDefaultContentMutation.isPending &&
												regenerateDefaultContentMutation.variables?.loId ===
													lo.id) ||
											(generateChapter0ContentMutation.isPending && c.num === 0)
												? "Regenerating..."
												: "Regenerate"}
										</button>
									</>
								)}
								<div>
									<div>{lo.name}</div>
									<div>{lo.description}</div>
									<div className="text-sm text-gray-600">
										Default Questions: {lo.defaultQuestionCount}
									</div>
								</div>
							</div>
						))}
					</div>
				))}
			</div>
		</Layout>
	);
}
