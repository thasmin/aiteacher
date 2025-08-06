import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import clsx from "clsx";
import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import Layout from "../components/Layout";
import Paywall from "../components/Paywall";
import TitlePopupContent from "../components/TitlePopupContent";
import { useToast } from "../components/ToastContext";
import { scoreBG, stripedBorderStyle } from "../lib/clientUtils";
import { useTRPC } from "../trpc/react";

export const Route = createFileRoute("/title/$slug")({
	component: RouteComponent,
	validateSearch: z.object({
		purchase: z.enum(["success", "cancel"]).optional(),
		chapter: z.string().optional(),
	}),
	params: z.object({ slug: z.string() }),
	loader: async ({ context: { queryClient, trpc, session }, params }) => {
		await Promise.all([
			queryClient.ensureQueryData(
				trpc.titles.bySlug.queryOptions({ slug: params.slug }),
			),
			queryClient.ensureQueryData(
				trpc.titles.assessments.queryOptions({ slug: params.slug }),
			),
		]);
		return { session };
	},
});

function RouteComponent() {
	const { slug } = Route.useParams();
	const { session } = Route.useLoaderData();

	const toast = useToast();
	const search = Route.useSearch();
	const navigate = Route.useNavigate();
	useEffect(() => {
		if (!search.purchase) return;
		if (search.purchase === "success") {
			toast.show(
				"Thank you for your purchase! You now have access to this course.",
				{ type: "success" },
			);
		} else if (search.purchase === "cancel") {
			toast.show("Purchase was canceled. You can try again later.", {
				type: "error",
			});
		}
		navigate({
			search: (prev) => {
				const { purchase: _purchase, ...rest } = prev;
				return rest;
			},
		});
	}, [search.purchase, navigate, toast]);

	const trpc = useTRPC();
	const titleQuery = useQuery(trpc.titles.bySlug.queryOptions({ slug }));
	const assessmentsQuery = useQuery(
		trpc.titles.assessments.queryOptions({ slug }),
	);

	const [showPaywall, setShowPaywall] = useState(false);

	const [selectedChapterSlug, setSelectedChapterSlug] = useState("");
	const [chapterRect, setChapterRect] = useState<DOMRect | null>(null);
	const handleSelectChapter = useCallback((chapterSlug: string) => {
		setSelectedChapterSlug(chapterSlug);
		const el = document.getElementById(`chapter-${chapterSlug}`);
		if (!el) return;
		setChapterRect(el.getBoundingClientRect());
	}, []);

	const { chapter: startChapterSlug } = Route.useSearch();
	useEffect(() => {
		if (!startChapterSlug || selectedChapterSlug !== "") return;
		handleSelectChapter(startChapterSlug);
		navigate({
			to: "/title/$slug",
			params: { slug },
			search: {},
			replace: true,
		});
	}, [
		slug,
		navigate,
		startChapterSlug,
		handleSelectChapter,
		selectedChapterSlug,
	]);

	return (
		<Layout title={titleQuery.data?.name} icons="titles" backTo="/titles">
			<div className="flex flex-wrap gap-5 md:gap-7 isolate justify-center md:justify-start">
				<div
					className="grid rounded-[2rem] p-2.5 shadow-lg w-[180px] md:w-[210px] h-[240px] md:h-[300px] isolate"
					style={{
						...stripedBorderStyle(titleQuery.data?.color ?? "#fdf6f0"),
						viewTransitionName: `folder-title-${titleQuery.data?.id}`,
					}}
				>
					<div className="col-start-1 row-start-1 bg-white rounded-2xl w-full h-full border border-gray-200 flex flex-col justify-end p-4 gap-2 z-20">
						<p className="text-xs text-gray-500">
							{titleQuery.data?.tags.join(", ")}
						</p>
						<p className="font-bold">{titleQuery.data?.name}</p>
					</div>
				</div>
				{assessmentsQuery.data?.map((chapter, index) => (
					<Dialog.Root
						key={chapter.id}
						open={selectedChapterSlug === chapter.slug}
						onOpenChange={(open) => {
							if (!open) {
								setSelectedChapterSlug("");
								setChapterRect(null);
							}
						}}
					>
						<Dialog.Trigger asChild>
							<button
								type="button"
								onClick={() => handleSelectChapter(chapter.slug)}
								id={`chapter-${chapter.slug}`}
								style={{ viewTransitionName: `chapter-${chapter.id}` }}
								className={clsx(
									"w-[160px] md:w-[200px] h-[240px] md:h-[300px]",
									"px-3 md:px-6 py-5 md:py-10",
									"text-left bg-white rounded-[2rem] flex flex-col gap-2 relative transition-all duration-300",
									"hover:shadow-lg transition-all duration-500 hover:rotate-2",
									{ "opacity-0": selectedChapterSlug === chapter.slug },
								)}
							>
								{!chapter.hasAccess && (
									<div className="absolute top-2 right-2 w-11 h-11 rounded-full text-2xl bg-[#F1F1F1] flex items-center justify-center">
										<svg className="w-5 h-5 fill-none" viewBox="0 0 20 21">
											<title>lock icon</title>
											<path
												d="M5.5 7.83315V7.07124C5.5 4.53882 7.50714 2.49982 10 2.49982C12.4929 2.49982 14.5 4.53882 14.5 7.07124V7.83315M5.5 7.83315C4.675 7.83315 4 8.51886 4 9.35696V16.976C4 17.8141 4.675 18.4998 5.5 18.4998H14.5C15.325 18.4998 16 17.8141 16 16.976V9.35696C16 8.51886 15.325 7.83315 14.5 7.83315M5.5 7.83315H14.5M10 13.9998V11.9998"
												stroke="#262626"
												strokeWidth="1.66667"
												strokeLinecap="round"
											/>
										</svg>
									</div>
								)}
								{chapter.hasAccess &&
									chapter.los.every((lo) => lo.score && lo.score >= 90) && (
										<div
											className={clsx(
												scoreBG(chapter.score),
												"absolute top-2 right-2 w-11 h-11 rounded-full text-2xl flex items-center justify-center",
											)}
										>
											<svg className="w-8 h-8 fill-none" viewBox="0 0 24 24">
												<path
													d="M6 12.5L10 16.5L18 8.5"
													stroke="currentColor"
													strokeWidth="2"
													strokeLinecap="round"
													strokeLinejoin="round"
												/>
											</svg>
										</div>
									)}
								{chapter.hasAccess &&
									!chapter.los.every((lo) => lo.score && lo.score >= 90) &&
									chapter.los.some((lo) => lo.score) && (
										<div className="absolute top-2 right-2 w-11 h-11 rounded-full text-2xl flex items-center justify-center bg-[#78D8FF]">
											<svg className="w-8 h-8 fill-none" viewBox="0 0 24 24">
												<path
													d="M12 5v10 M8 15l4 4 4-4"
													stroke="currentColor"
													strokeWidth="2"
													strokeLinecap="round"
												/>
											</svg>
										</div>
									)}
								<div className="text-xs">Chapter {index + 1}</div>
								<div className="font-semibold text-sm">{chapter.name}</div>
								<div className="mt-2 text-sm line-clamp-5 lg:line-clamp-7">
									{chapter.description}
								</div>
							</button>
						</Dialog.Trigger>
						<Dialog.Portal>
							<Dialog.Overlay className="fixed inset-0 bg-black/10 backdrop-blur" />
							<Dialog.Content>
								<Dialog.Title className="sr-only">Chapter details</Dialog.Title>
								<Dialog.Description className="sr-only">
									A description of the chapter, its learning objects, and your
									progress.
								</Dialog.Description>
								<TitlePopupContent
									session={session}
									chapter={chapter}
									sourceRect={chapterRect}
									onShowPaywall={() => setShowPaywall(true)}
									titleColor={titleQuery.data?.color}
								/>
							</Dialog.Content>
						</Dialog.Portal>
					</Dialog.Root>
				))}
			</div>

			<Paywall
				show={showPaywall}
				onClose={() => setShowPaywall(false)}
				titleId={titleQuery.data?.id ?? 0}
				titleName={titleQuery.data?.name ?? ""}
			/>
		</Layout>
	);
}
