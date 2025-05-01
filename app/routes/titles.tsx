import {
	useMutation,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import clsx from "clsx";
import { useEffect, useState } from "react";
import { z } from "zod";
import Folder from "../components/Folder";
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

	const [hoveredCard, setHoveredCard] = useState(-1);
	// these need to be literals so tailwindcss can pick them up
	const translateClassNames = [
		"translate-x-2",
		"translate-x-4",
		"translate-x-6",
		"translate-x-8",
		"translate-x-10",
		"translate-x-12",
		"translate-x-14",
		"translate-x-16",
	];

	return (
		<Layout>
			<div className="w-dvw lg:w-4xl">
				<h1 className="text-2xl font-bold mb-6">Available Titles</h1>
				<div className="flex flex-wrap gap-4 mb-10">
					{titlesQuery.data.map((title) => (
						<Link
							to="/title/$titleId"
							params={{ titleId: title.id }}
							key={title.id}
							className="w-[200px] h-[300px] relative flex flex-col justify-end isolate"
							onMouseEnter={() => setHoveredCard(title.id)}
							onMouseLeave={() => setHoveredCard(-1)}
							viewTransition
						>
							<div className="absolute inset-2">
								<div className="relative w-full h-full isolate">
									{title.chapters.map((_, index) => (
										<div
											key={index}
											className={clsx(
												"absolute rounded-2xl bg-white w-full h-full transition-all",
												{
													[translateClassNames[index < 8 ? index : 7]]:
														hoveredCard === title.id,
													"shadow-folderpaper": hoveredCard === title.id,
												},
											)}
											style={{
												zIndex: 10 - index,
												viewTransitionName: `chapter-${index}`,
											}}
										/>
									))}
								</div>
							</div>
							<Folder
								viewTransitionName="folder"
								colorClassName="fill-[#F0FFD1]"
								label={title.name}
								tag="Category tag"
							/>
						</Link>
					))}
				</div>
			</div>
		</Layout>
	);
}
