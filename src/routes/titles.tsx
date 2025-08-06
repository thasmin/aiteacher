// biome-ignore-all lint/correctness/noUnusedVariables: leaving commented purchase code temporarily
import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect } from "react";
import { z } from "zod";
import Layout from "../components/Layout";
import { stripedBorderStyle } from "../lib/clientUtils";
import {
	checkTitlePurchase,
	createTitleCheckoutUrl,
	getTitlePurchaseDetails,
} from "../lib/stripeServerFns";
import { useTRPC } from "../trpc/react";

export const Route = createFileRoute("/titles")({
	component: RouteComponent,
	validateSearch: z.object({
		purchase: z.enum(["success", "cancel"]).optional(),
		titleId: z
			.string()
			.optional()
			.transform((val) => (val ? Number.parseInt(val, 10) : undefined)),
	}),
	loader: async ({ context: { queryClient, session, trpc } }) => {
		await queryClient.ensureQueryData(
			trpc.titles.listWithChapters.queryOptions(),
		);
		return { session };
	},
});

function RouteComponent() {
	const trpc = useTRPC();
	const titlesQuery = useQuery(trpc.titles.listWithChapters.queryOptions());

	const search = Route.useSearch();
	const _checkPurchaseServerFn = useServerFn(checkTitlePurchase);
	const _getTitlePurchaseDetailsServerFn = useServerFn(getTitlePurchaseDetails);
	const createTitleCheckoutUrlServerFn = useServerFn(createTitleCheckoutUrl);

	useEffect(() => {
		if (search.purchase === "success" && search.titleId) {
			alert("Thank you for your purchase! You now have access to this course.");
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

	const _formatPrice = (price?: number, currency?: string) => {
		if (price === undefined || currency === undefined) return "";
		return new Intl.NumberFormat("en-US", {
			style: "currency",
			currency: currency,
		}).format(price);
	};

	return (
		<Layout title="Available Courses" icons="titles">
			<div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6 md:gap-12 mb-10 mx-1">
				{titlesQuery.isLoading && (
					<div className="w-full text-center text-gray-500">Loading...</div>
				)}
				{titlesQuery.data?.map((title) => (
					<Link
						key={title.id}
						to="/title/$slug"
						params={{ slug: title.slug }}
						viewTransition
						preload="intent"
						className="grid rounded-[2rem] p-2.5 shadow-lg w-[180px] md:w-[210px] h-[240px] md:h-[300px] isolate hover:shadow-2xl transition-all duration-500 hover:rotate-2"
						style={{
							...stripedBorderStyle(title.color),
							viewTransitionName: `folder-title-${title.id}`,
						}}
					>
						<div className="col-start-1 row-start-1 bg-white rounded-2xl w-full h-full border border-gray-200 flex flex-col justify-end p-4 gap-2 z-20">
							<p className="text-xs text-gray-500">{title.tags.join(", ")}</p>
							<p className="font-bold">{title.name}</p>
						</div>
						{title.chapters.map((chapter, index) => (
							<div
								key={index}
								className="col-start-1 row-start-1 rounded-2xl bg-white transition-all z-0"
								style={{ viewTransitionName: `chapter-${chapter.id}` }}
							/>
						))}
					</Link>
				))}
			</div>
		</Layout>
	);
}
