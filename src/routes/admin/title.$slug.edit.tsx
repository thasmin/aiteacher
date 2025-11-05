import { useMutation, useQuery } from "@tanstack/react-query";
import {
	createFileRoute,
	Link,
	redirect,
	useRouter,
} from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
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

const generateSqlScript = createServerFn({ method: "GET" })
	.inputValidator(z.object({ slug: z.string() }))
	.handler(async ({ data: { slug } }) => {
		const title = await db
			.selectFrom("titles")
			.where("slug", "=", slug)
			.selectAll()
			.executeTakeFirst();
		if (!title) return { success: false as const, message: "Title not found" };
		const sql: string[] = [];
		sql.push(
			`INSERT INTO titles (slug, name, ord, color, tags, price)
  VALUES ('${title.slug}', '${title.name}', '${title.ord}', '${title.color}', '{${title.tags.map((t) => `"${t}"`).join(",")}}', ${title.price});`,
		);
		const chapters = await db
			.selectFrom("chapters")
			.where("titleId", "=", title.id)
			.selectAll()
			.execute();
		for (const chapter of chapters) {
			sql.push(
				`INSERT INTO chapters (title_id, num, name, slug, description, question)
  SELECT id, '${chapter.num}', '${chapter.name}', '${chapter.slug}', '${chapter.description.replaceAll("'", "''")}', '${chapter.question.replaceAll("'", "''")}' FROM titles WHERE slug = '${slug}';`,
			);
		}
		const los = await db
			.selectFrom("learningObjectives as lo")
			.innerJoin("chapters as c", "c.id", "lo.chapterId")
			.where(
				"chapterId",
				"in",
				chapters.map((c) => c.id),
			)
			.select(["lo.name", "lo.description", "lo.num", "c.slug as chapterSlug"])
			.execute();
		for (const lo of los) {
			sql.push(
				`INSERT INTO learning_objectives (chapter_id, name, description, num)
  SELECT c.id, '${lo.name}', '${lo.description.replaceAll("'", "''")}', '${lo.num}' FROM chapters c JOIN titles t ON c.title_id = t.id WHERE t.slug = '${slug}' AND c.slug = '${lo.chapterSlug}';`,
			);
		}
		const flashcards = await db
			.selectFrom("flashcards as f")
			.innerJoin("chapters as c", "c.id", "f.chapterId")
			.where("c.titleId", "=", title.id)
			.where("f.userId", "is", null)
			.select(["f.front", "f.back", "c.slug as chapterSlug"])
			.execute();
		for (const flashcard of flashcards) {
			sql.push(
				`INSERT INTO flashcards (chapter_id, front, back)
	SELECT c.id, '${flashcard.front.replaceAll("'", "''")}', '${flashcard.back.replaceAll("'", "''")}' FROM chapters c JOIN titles t ON c.title_id = t.id WHERE t.slug = '${slug}' AND c.slug = '${flashcard.chapterSlug}';`,
			);
		}
		return { success: true as const, sql };
	});

const countChaptersWithoutFlashcards = createServerFn({
	method: "GET",
})
	.inputValidator(z.object({ slug: z.string() }))
	.handler(async ({ data: { slug } }) =>
		db
			.selectFrom("chapters as c")
			.innerJoin("titles as t", "c.titleId", "t.id")
			.where("t.slug", "=", slug)
			.where("c.id", "not in", (eb) =>
				eb
					.selectFrom("flashcards as f")
					.select("f.chapterId")
					.where("f.userId", "is", null),
			)
			.select((eb) => eb.fn.count<number>("c.id").as("count"))
			.executeTakeFirstOrThrow(),
	);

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

	const countFlashcardsFn = useServerFn(countChaptersWithoutFlashcards);
	const flashcardCounts = useQuery({
		queryKey: ["title", params.slug, "flashcardCounts"],
		queryFn: () => countFlashcardsFn({ data: { slug: params.slug } }),
		staleTime: 1000 * 60 * 5,
	});
	const generateFlashcardsMutation = useMutation(
		trpc.chapters.generateFlashcardsForTitle.mutationOptions(),
	);
	const handleGenerateFlashcards = async () => {
		await generateFlashcardsMutation.mutateAsync({ titleSlug: params.slug });
		flashcardCounts.refetch();
	};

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

	const scriptFn = useServerFn(generateSqlScript);
	const [sqlScript, setSqlScript] = useState("");
	const handleGenerateSql = async () => {
		const result = await scriptFn({ data: { slug: params.slug } });
		setSqlScript(result.sql?.join("\n") || "");
	};
	const handleCopySqlScript = () => {
		if (!sqlScript) return;
		navigator.clipboard.writeText(sqlScript).then(() => {
			toast.show("SQL script copied to clipboard", { type: "success" });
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

			<div className="h-0.5 bg-gray-700 my-4" />
			{flashcardCounts.isLoading && (
				<div className="text-gray-500">
					Loading number of chapters without flashcards...
				</div>
			)}
			{flashcardCounts.isError && (
				<div className="text-red-500">
					Error loading chapters without flashcards:{" "}
					{flashcardCounts.error.message}
				</div>
			)}
			{generateFlashcardsMutation.isError && (
				<div className="text-red-500">
					Error loading chapters without flashcards:{" "}
					{generateFlashcardsMutation.error.message}
				</div>
			)}
			{flashcardCounts.data && (
				<div className="flex flex-col gap-2 items-start">
					<div>
						{flashcardCounts.data.count} chapters are missing flashcards.
					</div>
					{flashcardCounts.data.count > 0 && (
						<button
							type="button"
							className="bg-blue-500 text-white p-2 rounded"
							onClick={handleGenerateFlashcards}
							disabled={generateFlashcardsMutation.isPending}
						>
							{generateFlashcardsMutation.isPending
								? "Generating..."
								: "Generate"}
						</button>
					)}
				</div>
			)}

			<div className="h-0.5 bg-gray-700 my-4" />

			<div className="flex gap-4 items-center mt-4">
				<button
					type="button"
					className="p-2 bg-green-500 text-white rounded"
					onClick={handleGenerateSql}
				>
					Generate creation SQL script
				</button>
				<button
					type="button"
					className="p-2 bg-blue-500 text-white rounded"
					onClick={handleCopySqlScript}
				>
					Copy
				</button>{" "}
			</div>

			<pre className="p-2 bg-white mt-4 rounded text-xs whitespace-pre-wrap">
				{sqlScript || "Click the button to generate SQL script"}
			</pre>
		</Layout>
	);
}
