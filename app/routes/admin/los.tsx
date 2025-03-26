import {
	useMutation,
	useQuery,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { sql } from "bun";
import { useState } from "react";
import { z } from "zod";
import EditLODialog from "../../components/EditLODialog";
import Layout from "../../components/Layout";

const loadTitles = createServerFn({ method: "GET" }).handler(async () => {
	return sql`SELECT t.id, t.name, author FROM titles t ORDER BY t.name`;
});

const titlesQueryOptions = {
	queryKey: ["titles"],
	queryFn: () => loadTitles(),
};

const deleteLO = createServerFn({ method: "POST" })
	.validator(z.object({ id: z.number() }))
	.handler(async ({ data: { id } }) => {
		await sql`UPDATE learning_objectives SET deleted = true WHERE id = ${id}`;
	});

interface DBChapterWithLO {
	chapter_id: number;
	chapter_name: string;
	chapter_num: number;
	lo_id: number;
	lo_name: string;
	lo_description: string;
}
interface ChapterWithLOs {
	id: number;
	name: string;
	num: number;
	los: {
		id: number;
		name: string;
		description: string;
	}[];
}
const loadChaptersWithLOs = createServerFn({ method: "GET" })
	.validator(z.object({ titleId: z.number() }))
	.handler(async ({ data: { titleId } }) => {
		const chapters: DBChapterWithLO[] = await sql`
		SELECT c.id chapter_id, c.name chapter_name, c.num chapter_num, lo.id lo_id, lo.name lo_name, lo.description lo_description
		FROM chapters c
    JOIN learning_objectives lo ON lo.chapter_id = c.id
		WHERE c.title_id = ${titleId} AND NOT lo.deleted
		ORDER BY c.num, lo.id
	`;
		return chapters.reduce((acc, c) => {
			if (!acc.find((a) => a.id === c.chapter_id)) {
				acc.push({
					id: c.chapter_id,
					name: c.chapter_name,
					num: c.chapter_num,
					los: [],
				});
			}
			const chapter = acc.find((a) => a.id === c.chapter_id);
			chapter?.los.push({
				id: c.lo_id,
				name: c.lo_name,
				description: c.lo_description,
			});
			return acc;
		}, [] as ChapterWithLOs[]);
	});

export const Route = createFileRoute("/admin/los")({
	loader: async ({ context: { queryClient } }) => {
		queryClient.ensureQueryData(titlesQueryOptions);
	},
	component: RouteComponent,
});

function RouteComponent() {
	const { session } = Route.parentRoute.useLoaderData();
	const titles = useSuspenseQuery(titlesQueryOptions);
	const [titleId, setTitleId] = useState(`${session?.titleId}`);
	const chapters = useQuery({
		queryKey: ["title", titleId, "chapters", "los"],
		queryFn: () => loadChaptersWithLOs({ data: { titleId: +titleId } }),
		enabled: !!titleId,
	});

	const queryClient = useQueryClient();

	const [deletingLO, setDeletingLO] = useState<{ id: number; name: string }>();
	const deleteLOMutation = useMutation({
		mutationFn: useServerFn(deleteLO),
		onSuccess: () => {
			setDeletingLO(undefined);
			queryClient.invalidateQueries({
				queryKey: ["title", titleId, "chapters", "los"],
			});
		},
	});

	const [editingLO, setEditingLO] = useState<{
		id?: number;
		chapterId?: number;
		name: string;
		description: string;
	} | null>(null);
	const handleAddLO = (chapterId: number) => {
		setEditingLO({ chapterId, name: "", description: "" });
	};
	const handleGenerateLO = (chapterId: number) => {
		setEditingLO(null);
	};

	return (
		<Layout>
			<EditLODialog
				lo={editingLO}
				onClose={() => setEditingLO(null)}
				onSave={() => {
					setEditingLO(null);
					queryClient.invalidateQueries({
						queryKey: ["title", titleId, "chapters", "los"],
					});
				}}
			/>

			<dialog open={!!deletingLO} onClose={() => setDeletingLO(undefined)}>
				<div className="fixed inset-0 z-10 flex items-center justify-center bg-black/70">
					<div className="flex flex-col gap-4 p-4 bg-white rounded shadow">
						<div>Are you sure you want to delete {deletingLO?.name}?</div>
						<div className="flex gap-2 mt-4 justify-between">
							<button
								type="button"
								className="border rounded p-1"
								onClick={() => setDeletingLO(undefined)}
							>
								Cancel
							</button>
							<button
								type="button"
								className="border rounded p-1 bg-red-700 text-white"
								onClick={() => {
									if (!deletingLO) return;
									deleteLOMutation.mutate({ data: { id: deletingLO.id } });
								}}
							>
								Yes, delete
							</button>
						</div>
					</div>
				</div>
			</dialog>

			<div className="max-w-4xl mx-auto">
				<div>Choose a title</div>
				<select
					className="border rounded"
					value={titleId}
					onChange={(e) => setTitleId(e.target.value)}
				>
					<option value="">---</option>
					{titles.data.map((t) => (
						<option key={t.id} value={t.id}>
							{t.name}
						</option>
					))}
				</select>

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
								<button
									type="button"
									className="border rounded p-1 ml-2"
									onClick={() => handleGenerateLO(c.id)}
								>
									Generate
								</button>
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
									<div>
										<div>{lo.name}</div>
										<div>{lo.description}</div>
									</div>
								</div>
							))}
						</div>
					))}
				</div>
			</div>
		</Layout>
	);
}
