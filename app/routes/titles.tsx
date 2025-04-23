import {
	useMutation,
	useQuery,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { useEffect } from "react";
import { z } from "zod";
import Layout from "../components/Layout";
import db from "../lib/db/db";
import {
	checkTitlePurchase,
	createTitleCheckoutUrl,
	getTitlePurchaseDetails,
} from "../lib/stripeServerFns";

interface Chapter {
	id: number;
	name: string;
	author: string;
	chapterId: number;
	chapterName: string;
	chapterNum: number;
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
		const chapters = await db
			.selectFrom("titles as t")
			.innerJoin("chapters as c", "t.id", "c.titleId")
			.select([
				"t.id as id",
				"t.name as name",
				"author",
				"c.id as chapterId",
				"c.name as chapterName",
				"c.num as chapterNum",
			])
			.orderBy("t.name")
			.orderBy("c.num")
			.execute();
		return chapters.reduce((acc, c) => {
			const chapter = {
				id: c.chapterId,
				name: c.chapterName,
				num: c.chapterNum,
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
	loader: async ({ context: { queryClient, session } }) => {
		await queryClient.ensureQueryData(titleQueryOptions());
		return { session };
	},
});

function RouteComponent() {
	const { session } = Route.useLoaderData();
	const search = Route.useSearch();
	const titlesQuery = useSuspenseQuery(titleQueryOptions());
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
							<div className="flex justify-between items-start mb-4 gap-6">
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
