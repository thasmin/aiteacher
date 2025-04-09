import {
	useMutation,
	useQuery,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { sql } from "bun";
import clsx from "clsx";
import { useEffect } from "react";
import { z } from "zod";
import Layout from "../components/Layout";
import {
	checkTitlePurchase,
	createTitleCheckoutUrl,
	getTitlePurchaseDetails,
} from "../lib/stripeServerFns";
import { getUser } from "../lib/utils";

interface Chapter {
	id: number;
	name: string;
	author: string;
	chapter_id: number;
	chapter_name: string;
	chapter_num: number;
}

interface Title {
	id: number;
	name: string;
	author: string;
	chapters: { id: number; name: string; num: number }[];
	purchaseStatus?: {
		purchased: boolean;
		subscription: boolean;
		price?: number;
		currency?: string;
	};
}

const loadTitlesAndChapters = createServerFn({ method: "GET" }).handler(
	async () => {
		const chapters = (await sql`
		SELECT t.id id, t.name name, author, c.id chapter_id, c.name chapter_name, c.num chapter_num
		FROM titles t JOIN chapters c ON t.id = c.title_id
		ORDER BY t.name, c.num
	`) as Chapter[];
		return chapters.reduce((acc, c) => {
			const chapter = {
				id: c.chapter_id,
				name: c.chapter_name,
				num: c.chapter_num,
			};
			const title = acc.find((title) => title.id === c.id);
			if (!title) {
				acc.push({
					id: c.id,
					name: c.name,
					author: c.author,
					chapters: [chapter],
				});
			} else {
				title.chapters.push(chapter);
			}
			return acc;
		}, [] as Title[]);
	},
);

const titleQueryOptions = () => ({
	queryKey: ["titles", "chapters"],
	queryFn: () => loadTitlesAndChapters(),
});

export const Route = createFileRoute("/titles")({
	component: RouteComponent,
	validateSearch: z.object({
		purchase: z.enum(["success", "cancel"]).optional(),
		titleId: z
			.string()
			.optional()
			.transform((val) => (val ? Number.parseInt(val, 10) : undefined)),
	}),
	loader: async ({ context: { queryClient } }) => {
		await queryClient.ensureQueryData(titleQueryOptions());
	},
});

const changeChapterFn = createServerFn({ method: "POST" })
	.validator(z.object({ chapterId: z.number() }))
	.handler(async ({ data: { chapterId } }) => {
		const sessionId = getCookie("aitSession");
		if (!sessionId) return { result: "error", error: "No sessionId cookie" };
		const user = await getUser(sessionId);
		if (!user) return { result: "error", error: "Not logged in" };
		await Promise.all([
			sql`UPDATE sessions SET chapter_id = ${chapterId} WHERE session_id = ${sessionId}`,
			sql`UPDATE users SET last_chapter_id = ${chapterId} WHERE id = ${user.id}`,
		]);
		return { result: "ok" };
	});

function RouteComponent() {
	const { session } = Route.parentRoute.useLoaderData();
	const search = Route.useSearch();
	const titlesQuery = useSuspenseQuery(titleQueryOptions());
	const changeChapterServerFn = useServerFn(changeChapterFn);
	const checkPurchaseServerFn = useServerFn(checkTitlePurchase);
	const getTitlePurchaseDetailsServerFn = useServerFn(getTitlePurchaseDetails);
	const createTitleCheckoutUrlServerFn = useServerFn(createTitleCheckoutUrl);
	const queryClient = useQueryClient();

	useEffect(() => {
		if (search.purchase === "success" && search.titleId) {
			alert("Thank you for your purchase! You now have access to this title.");
		} else if (search.purchase === "cancel" && search.titleId) {
			alert("Purchase was canceled. You can try again later.");
		}
	}, [search.purchase, search.titleId]);

	const { mutate: changeChapter } = useMutation({
		mutationKey: ["changeChapter"],
		mutationFn: async (chapterId: number) => {
			await changeChapterServerFn({ data: { chapterId } });
			queryClient.invalidateQueries(titleQueryOptions());
		},
	});

	const { mutate: purchaseTitle, isPending: isPurchasing } = useMutation({
		mutationKey: ["purchaseTitle"],
		mutationFn: async (titleId: number) => {
			const result = await createTitleCheckoutUrlServerFn({
				data: { titleId },
			});
			if (result.success && result.url) {
				window.location.href = result.url;
			} else {
				throw new Error(result.error || "Failed to create checkout URL");
			}
		},
		onError: (error) => {
			alert(
				`Error: ${error instanceof Error ? error.message : "Unknown error occurred"}`,
			);
		},
	});

	const formatPrice = (price?: number, currency?: string) => {
		if (price === undefined || currency === undefined) return "";
		return new Intl.NumberFormat("en-US", {
			style: "currency",
			currency: currency,
		}).format(price);
	};

	return (
		<Layout>
			<h1 className="text-2xl font-bold mb-6">Available Titles</h1>
			<div className="space-y-8">
				{titlesQuery.data.map((title) => {
					const { data: purchaseStatus } = useQuery({
						queryKey: ["titlePurchase", title.id],
						queryFn: async () => {
							if (!session) return { purchased: false };

							const [purchaseCheck, priceDetails] = await Promise.all([
								checkPurchaseServerFn({ data: { titleId: title.id } }),
								getTitlePurchaseDetailsServerFn({
									data: { titleId: title.id },
								}),
							]);

							return {
								purchased: purchaseCheck.purchased,
								subscription: purchaseCheck.subscription,
								price: priceDetails.title?.price,
								currency: priceDetails.title?.currency,
							};
						},
						enabled: !!session,
					});

					return (
						<div key={title.id} className="border rounded-lg p-4 shadow-sm">
							<div className="flex justify-between items-start mb-4">
								<h2 className="text-xl font-semibold">{title.name}</h2>
								<div>
									{!purchaseStatus ? (
										<span className="text-gray-500">Loading...</span>
									) : purchaseStatus.purchased ? (
										<span className="bg-green-100 text-green-800 px-2 py-1 rounded text-sm">
											{purchaseStatus.subscription
												? "Included in Subscription"
												: "Purchased"}
										</span>
									) : (
										<div className="flex flex-col items-end">
											<span className="font-medium mb-1">
												{formatPrice(
													purchaseStatus.price,
													purchaseStatus.currency,
												)}
											</span>
											<button
												type="button"
												className="bg-blue-500 hover:bg-blue-600 text-white px-3 py-1 rounded text-sm"
												onClick={() => purchaseTitle(title.id)}
												disabled={isPurchasing}
											>
												{isPurchasing ? "Processing..." : "Purchase"}
											</button>
										</div>
									)}
								</div>
							</div>
							<p className="text-gray-600 mb-2">Author: {title.author}</p>
							<div className="mt-4">
								<h3 className="font-medium mb-2">Chapters:</h3>
								<ul className="ml-5 space-y-2">
									{title.chapters.map((chapter) => (
										<li key={chapter.id} className="flex gap-2 items-center">
											<span className="text-gray-700">
												{chapter.num}. {chapter.name}
											</span>
											<button
												type="button"
												className={clsx(
													"rounded border p-1 text-sm",
													session?.chapterId === chapter.id
														? "bg-blue-300 text-blue-800"
														: "bg-gray-100 hover:bg-gray-200",
												)}
												onClick={() => changeChapter(chapter.id)}
											>
												{session?.chapterId === chapter.id
													? "Current"
													: "Select"}
											</button>
										</li>
									))}
								</ul>
							</div>
						</div>
					);
				})}
			</div>
		</Layout>
	);
}
