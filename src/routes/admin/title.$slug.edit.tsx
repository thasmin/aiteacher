import { useMutation, useQuery } from "@tanstack/react-query";
import {
	createFileRoute,
	Link,
	redirect,
	useRouter,
} from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useState } from "react";
import * as z from "zod/v4";
import Layout from "../../components/Layout";
import { useToast } from "../../components/ToastContext";
import db from "../../lib/db/db";
import { useTRPC } from "../../trpc/react";

const saveTitle = createServerFn({
	method: "POST",
})
	.inputValidator(
		z.object({
			slug: z.string(),
			name: z.string().min(1, "Name is required"),
			newSlug: z.string().min(1, "Slug is required"),
			ord: z.number(),
			color: z.string(),
			tags: z.array(z.string()),
		}),
	)
	.handler(async ({ data: { slug, name, newSlug, ord, color, tags } }) => {
		const title = await db
			.selectFrom("titles")
			.where("slug", "=", slug)
			.select(["id"])
			.executeTakeFirst();
		if (!title) return { success: false as const, message: "Title not found" };
		await db
			.updateTable("titles")
			.set({ name, slug: newSlug, ord, color, tags })
			.where("slug", "=", slug)
			.execute();
		return {
			success: true as const,
			message: "Title updated successfully",
			newSlug,
		};
	});

export const Route = createFileRoute("/admin/title/$slug/edit")({
	component: RouteComponent,
	params: z.object({ slug: z.string() }),
	loader: async ({ context: { queryClient, session, trpc }, params }) => {
		if (session?.role !== "admin") throw redirect({ to: "/" });
		await Promise.all([
			queryClient.fetchQuery(
				trpc.titles.bySlug.queryOptions({ slug: params.slug }),
			),
		]);
	},
});

function RouteComponent() {
	const params = Route.useParams();
	const router = useRouter();
	const trpc = useTRPC();
	const titleData = useQuery(
		trpc.titles.bySlug.queryOptions({ slug: params.slug }),
	);
	const title = titleData.data;
	const [priceInput, setPriceInput] = useState("");
	const [currencyInput, setCurrencyInput] = useState("usd");

	const toast = useToast();
	const saveMutation = useMutation({
		mutationFn: saveTitle,
		onSuccess: (data) => {
			toast.show(data.message, { type: data.success ? "success" : "error" });
			if (data.success && params.slug !== data.newSlug) {
				router.navigate({
					to: "/admin/title/$slug/edit",
					params: { slug: data.newSlug },
					replace: true,
				});
			}
		},
	});
	const handleEditSubmit = (e: React.FormEvent<HTMLFormElement>) => {
		e.preventDefault();
		const formData = Object.fromEntries(new FormData(e.currentTarget));
		const validated = z
			.object({
				name: z.string().min(1, "Name is required"),
				newSlug: z.string().min(1, "Slug is required"),
				ord: z
					.string()
					.regex(/^\d+$/)
					.transform((s) => +s),
				color: z.string(),
				tags: z.string().transform((s) =>
					s
						.split(",")
						.map((tag) => tag.trim())
						.filter(Boolean),
				),
			})
			.safeParse(formData);
		if (!validated.success)
			return toast.show(`Invalid form data: ${validated.error}`, {
				type: "error",
			});
		saveMutation.mutate({
			data: {
				slug: params.slug,
				...validated.data,
			},
		});
	};

	const syncStripePriceMutation = useMutation(
		trpc.titles.syncStripePrice.mutationOptions(),
	);
	const handleSyncStripePrice = async () => {
		try {
			const result = await syncStripePriceMutation.mutateAsync({
				slug: params.slug,
			});
			toast.show(
				`Price synced from Stripe: ${result.oldPrice} → ${result.newPrice} ${result.currency}`,
				{ type: "success" },
			);
			titleData.refetch();
		} catch (error) {
			toast.show(
				error instanceof Error ? error.message : "Failed to sync price",
				{ type: "error" },
			);
		}
	};

	const updatePriceMutation = useMutation(
		trpc.titles.updatePrice.mutationOptions(),
	);
	const handleUpdatePrice = async () => {
		const price = Number.parseInt(priceInput, 10);
		if (Number.isNaN(price) || price <= 0) {
			toast.show("Please enter a valid price (in cents)", { type: "error" });
			return;
		}
		try {
			await updatePriceMutation.mutateAsync({
				slug: params.slug,
				price,
				currency: currencyInput,
			});
			toast.show("Price updated successfully", { type: "success" });
			titleData.refetch();
			setPriceInput("");
		} catch (error) {
			toast.show(
				error instanceof Error ? error.message : "Failed to update price",
				{ type: "error" },
			);
		}
	};

	return (
		<Layout>
			<Link to="/admin/titles" className="block text-blue-500 mb-4">
				&larr; Back to Titles
			</Link>
			<h1 className="text-2xl">Editing {title?.name}</h1>
			<form onSubmit={handleEditSubmit}>
				<table>
					<tbody>
						<tr>
							<th className="p-2 text-left">Name</th>
							<td className="p-2">
								<input
									type="text"
									name="name"
									defaultValue={title?.name}
									className="w-sm border p-1 rounded bg-white"
								/>
							</td>
						</tr>
						<tr>
							<th className="p-2 text-left">Slug</th>
							<td className="p-2">
								<input
									type="text"
									name="newSlug"
									defaultValue={params.slug}
									className="w-sm border p-1 rounded bg-white"
								/>
							</td>
						</tr>
						<tr>
							<th className="p-2 text-left">Number</th>
							<td className="p-2">
								<input
									type="number"
									name="ord"
									defaultValue={title?.ord}
									className="w-sm border p-1 rounded bg-white"
								/>
							</td>
						</tr>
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

			<div className="h-0.5 bg-gray-700 my-4" />

			<div className="mb-4">
				<h2 className="text-xl mb-2">Stripe Price Management</h2>
				{title?.stripeProductId && (
					<div className="text-sm text-gray-600 mb-2">
						Stripe Product ID: {title.stripeProductId}
					</div>
				)}
				<div className="flex flex-col gap-4">
					<div className="flex items-center gap-4">
						<div>
							<strong>Current Price:</strong> {title?.price ?? "N/A"}{" "}
							{title?.currency ?? ""}
						</div>
						{title?.stripeProductId && (
							<button
								type="button"
								className="p-2 bg-purple-500 text-white rounded disabled:bg-gray-400"
								onClick={handleSyncStripePrice}
								disabled={syncStripePriceMutation.isPending}
							>
								{syncStripePriceMutation.isPending
									? "Syncing..."
									: "Sync from Stripe"}
							</button>
						)}
					</div>
					<div className="flex items-center gap-2">
						<input
							type="number"
							placeholder="Price (in cents)"
							value={priceInput}
							onChange={(e) => setPriceInput(e.target.value)}
							className="w-40 border p-2 rounded bg-white"
						/>
						<input
							type="text"
							placeholder="Currency"
							value={currencyInput}
							onChange={(e) => setCurrencyInput(e.target.value)}
							className="w-20 border p-2 rounded bg-white"
							maxLength={3}
						/>
						<button
							type="button"
							className="p-2 bg-green-500 text-white rounded disabled:bg-gray-400"
							onClick={handleUpdatePrice}
							disabled={updatePriceMutation.isPending}
						>
							{updatePriceMutation.isPending ? "Saving..." : "Update Price"}
						</button>
					</div>
				</div>
			</div>
		</Layout>
	);
}
