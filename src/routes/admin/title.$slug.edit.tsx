import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import z from "zod";
import Layout from "../../components/Layout";
import { useToast } from "../../components/ToastContext";
import db from "../../lib/db/db";
import { useTRPC } from "../../trpc/react";

const saveTitle = createServerFn({
	method: "POST",
})
	.validator(
		z.object({
			slug: z.string(),
			color: z.string(),
			tags: z.array(z.string()),
		}),
	)
	.handler(async ({ data: { slug, color, tags } }) => {
		const title = await db
			.selectFrom("titles")
			.where("slug", "=", slug)
			.select(["id"])
			.executeTakeFirst();
		if (!title) return { success: false as const, message: "Title not found" };
		await db
			.updateTable("titles")
			.set({ color, tags })
			.where("slug", "=", slug)
			.execute();
		return { success: true as const, message: "Title updated successfully" };
	});

export const Route = createFileRoute("/admin/title/$slug/edit")({
	component: RouteComponent,
	params: z.object({ slug: z.string() }),
	loader: async ({ context: { queryClient, session, trpc }, params }) => {
		if (session?.role !== "admin") throw redirect({ to: "/" });
		await queryClient.ensureQueryData(
			trpc.titles.bySlug.queryOptions({ slug: params.slug }),
		);
	},
});

function RouteComponent() {
	const params = Route.useParams();
	const trpc = useTRPC();
	const titleData = useQuery(
		trpc.titles.bySlug.queryOptions({ slug: params.slug }),
	);
	const title = titleData.data;

	const toast = useToast();
	const saveMutation = useMutation({
		mutationFn: saveTitle,
		onSuccess: (data) => {
			toast.show(data.message, { type: data.success ? "success" : "error" });
		},
	});
	const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
		e.preventDefault();
		const formData = new FormData(e.currentTarget);
		saveMutation.mutate({
			data: {
				slug: params.slug,
				color: formData.get("color") as string,
				tags: (formData.get("tags") as string)
					.split(",")
					.map((tag) => tag.trim())
					.filter(Boolean),
			},
		});
	};

	return (
		<Layout>
			<h1 className="text-2xl">Editing {title?.name}</h1>
			<form onSubmit={handleSubmit}>
				<table>
					<tbody>
						<tr>
							<th className="p-2 text-left">Color</th>
							<td className="p-2">
								<input
									type="text"
									name="color"
									defaultValue={title?.color}
									className="w-sm border p-1 rounded bg-white"
								/>
							</td>
						</tr>
						<tr>
							<th className="p-2 text-left">Tags</th>
							<td className="p-2">
								<input
									type="text"
									name="tags"
									defaultValue={title?.tags?.join(",")}
									className="w-sm border p-1 rounded bg-white"
								/>
							</td>
						</tr>
					</tbody>
					<tfoot>
						<tr>
							<td />
							<td className="p-2">
								<input
									type="submit"
									value="Save"
									className="p-2 bg-blue-500 text-white rounded"
								/>
							</td>
						</tr>
					</tfoot>
				</table>
			</form>
		</Layout>
	);
}
