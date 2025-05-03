import {
	useMutation,
	useQuery,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { z } from "zod";
import DeleteLODialog from "../../components/DeleteLODialog";
import EditLODialog from "../../components/EditLODialog";
import Layout from "../../components/Layout";
import { getSession } from "../../lib/auth";
import db from "../../lib/db/db";
import generateLOs from "../../lib/openai/generateLOs";

const loadTitles = createServerFn({ method: "GET" }).handler(async () => {
	return db
		.selectFrom("titles as t")
		.select(["t.id", "t.name", "author"])
		.orderBy("t.name")
		.execute();
});

const titlesQueryOptions = {
	queryKey: ["titles"],
	queryFn: () => loadTitles(),
};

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
		const chapters = await db
			.selectFrom("chapters as c")
			.leftJoin("learningObjectives as lo", "lo.chapterId", "c.id")
			.select([
				"c.id as chapterId",
				"c.name as chapterName",
				"c.num as chapterNum",
				"lo.id as loId",
				"lo.name as loName",
				"lo.description as loDescription",
			])
			.where("c.titleId", "=", titleId)
			.where((eb) =>
				eb.or([eb("lo.id", "is", null), eb("lo.deleted", "=", false)]),
			)
			.orderBy("c.num")
			.orderBy("lo.id")
			.execute();
		return chapters.reduce((acc, c) => {
			if (!acc.find((a) => a.id === c.chapterId)) {
				acc.push({
					id: c.chapterId,
					name: c.chapterName,
					num: c.chapterNum,
					los: [],
				});
			}
			if (c.loId) {
				const chapter = acc.find((a) => a.id === c.chapterId);
				chapter?.los.push({
					id: c.loId,
					name: c.loName ?? "",
					description: c.loDescription ?? "",
				});
			}
			return acc;
		}, [] as ChapterWithLOs[]);
	});

const generateLOsFn = createServerFn({ method: "POST" })
	.validator(z.object({ chapterId: z.number() }))
	.handler(async ({ data: { chapterId } }) => {
		const user = await getSession();
		if (user?.role !== "admin")
			throw new Error("cannot generate los: not admin");
		await generateLOs(chapterId);
		return { result: "ok" };
	});

export const Route = createFileRoute("/admin/los")({
	loader: async ({ context: { queryClient, session } }) => {
		await queryClient.ensureQueryData(titlesQueryOptions);
		return { session };
	},
	component: RouteComponent,
});

function RouteComponent() {
	const { session } = Route.useLoaderData();
	const titles = useSuspenseQuery(titlesQueryOptions);
	const [titleId, setTitleId] = useState(`${session?.titleId ?? 1}`);
	const queryKey = ["title", titleId, "chapters", "los"];
	const chapters = useQuery({
		queryKey,
		queryFn: () => loadChaptersWithLOs({ data: { titleId: +titleId } }),
		enabled: !!titleId,
	});

	const queryClient = useQueryClient();

	const [deletingLO, setDeletingLO] = useState<{ id: number; name: string }>();
	const [editingLO, setEditingLO] = useState<{
		id?: number;
		chapterId?: number;
		name: string;
		description: string;
	} | null>(null);
	const handleAddLO = (chapterId: number) => {
		setEditingLO({ chapterId, name: "", description: "" });
	};

	const generateLOsMutation = useMutation({
		mutationFn: useServerFn(generateLOsFn),
		onSuccess: () => queryClient.invalidateQueries({ queryKey }),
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
					queryClient.invalidateQueries({ queryKey });
				}}
			/>
			<DeleteLODialog
				lo={deletingLO}
				onClose={() => setDeletingLO(undefined)}
				onDelete={() => {
					setDeletingLO(undefined);
					queryClient.invalidateQueries({ queryKey });
				}}
			/>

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
								<div>
									<div>{lo.name}</div>
									<div>{lo.description}</div>
								</div>
							</div>
						))}
					</div>
				))}
			</div>
		</Layout>
	);
}
