// biome-ignore-all lint/correctness/noUnusedVariables: leaving commented purchase code temporarily
import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import clsx from "clsx";
import { useEffect, useState } from "react";
import { z } from "zod";
import Folder from "../components/Folder";
import Layout from "../components/Layout";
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

	const _formatPrice = (price?: number, currency?: string) => {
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
		<Layout title="Available Courses" icons="titles">
			<div className="w-dvw lg:w-4xl flex flex-wrap gap-12 mb-10">
				{titlesQuery.isLoading && (
					<div className="w-full text-center text-gray-500">Loading...</div>
				)}
				{titlesQuery.data?.map((title) => (
					<Link
						to="/title/$slug"
						params={{ slug: title.slug }}
						key={title.id}
						className="w-[160px] md:w-[200px] h-[240px] md:h-[300px] relative flex flex-col justify-end isolate"
						onMouseEnter={() => setHoveredCard(title.id)}
						onMouseLeave={() => setHoveredCard(-1)}
						viewTransition
					>
						<div className="absolute inset-2">
							<div className="relative w-full h-full isolate">
								{title.chapters.map((chapter, index) => (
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
											viewTransitionName: `chapter-${chapter.id}`,
										}}
									/>
								))}
							</div>
						</div>
						<Folder
							viewTransitionName={`folder-title-${title.id}`}
							color={title.color}
							label={title.name}
							tag={title.tags.join(", ")}
						/>
					</Link>
				))}
			</div>
		</Layout>
	);
}
