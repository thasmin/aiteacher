import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import clsx from "clsx";
import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import Layout from "../components/Layout";
import Paywall from "../components/Paywall";
import TitlePopupContent from "../components/TitlePopupContent";
import { scoreBG, stripedBorderStyle } from "../lib/clientUtils";
import { useTRPC } from "../trpc/react";

export const Route = createFileRoute("/certification/$slug")({
	component: RouteComponent,
	validateSearch: z.object({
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

interface NextActionCardProps {
	slug: string;
}

function NextActionCard({ slug }: NextActionCardProps) {
	const navigate = useNavigate();
	const trpc = useTRPC();
	const progressQuery = useQuery(trpc.titles.progress.queryOptions({ slug }));
	const titleQuery = useQuery(trpc.titles.bySlug.queryOptions({ slug }));

	const getNextAction = useCallback(() => {
		if (!progressQuery.data) return null;

		switch (progressQuery.data.status) {
			case "suggest-assessment":
			case "needs-assessment":
				return {
					type: "assessment" as const,
					chapterSlug: progressQuery.data.chapterSlug,
					chapterName: progressQuery.data.chapterName,
					message: `Tell us what you know about the chapter ${progressQuery.data.chapterName}`,
				};
			case "suggest-lo":
				return {
					type: "learning-objective" as const,
					chapterSlug: progressQuery.data.chapterSlug,
					chapterName: progressQuery.data.chapterName,
					loSlug: progressQuery.data.loSlug,
					loName: progressQuery.data.loName,
					message: progressQuery.data.redo
						? `Review "${progressQuery.data.loName}" (Previous score: ${progressQuery.data.prevScore}%)`
						: `Learn about "${progressQuery.data.loName}"`,
				};
			case "all-done":
				return {
					type: "complete" as const,
					message: "Congratulations! You've completed all chapters.",
				};
			default:
				return null;
		}
	}, [progressQuery.data]);
	const nextAction = getNextAction();
	if (!nextAction) return null;

	return (
		<div
			className="w-full md:w-auto md:flex-1 md:min-w-[300px] md:max-w-[400px] h-[240px] md:h-[300px] grid rounded-4xl p-2.5 shadow-lg isolate order-first md:order-none"
			style={stripedBorderStyle(titleQuery.data?.color ?? "#fdf6f0")}
		>
			<div className="col-start-1 row-start-1 bg-white rounded-2xl w-full h-full border border-gray-200 p-6 z-20">
				<div className="flex items-start gap-3">
					<div className="flex-1">
						<h3 className="font-semibold mb-1 text-lg">Next Steps</h3>
						<p className="text-sm mb-1">{nextAction.message}</p>
						{nextAction.type === "learning-objective" && (
							<p className="text-sm mb-3">(from {nextAction.chapterName})</p>
						)}
						{nextAction.type === "assessment" && (
							<button
								type="button"
								onClick={() =>
									navigate({
										to: "/certification/$titleSlug/chapter/$chapterSlug",
										params: {
											titleSlug: slug,
											chapterSlug: nextAction.chapterSlug,
										},
									})
								}
								className="bg-sky-dark hover:bg-sky hover:scale-115 text-white px-4 py-2 rounded-lg text-sm font-medium transition-all"
							>
								Start Assessment
							</button>
						)}
						{nextAction.type === "learning-objective" && (
							<button
								type="button"
								onClick={() =>
									navigate({
										to: "/certification/$titleSlug/chapter/$chapterSlug/lesson/$loSlug",
										params: {
											titleSlug: slug,
											chapterSlug: nextAction.chapterSlug,
											loSlug: nextAction.loSlug,
										},
									})
								}
								className="bg-sky-dark hover:bg-sky hover:scale-105 text-white px-4 py-2 rounded-lg text-sm font-medium transition-all"
							>
								Continue Learning
							</button>
						)}
					</div>
				</div>
			</div>
		</div>
	);
}

function RouteComponent() {
	const { slug } = Route.useParams();
	const { session } = Route.useLoaderData();
	const navigate = Route.useNavigate();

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
			to: "/certification/$slug",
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
		<Layout
			title={titleQuery.data?.name}
			icons="titles"
			backTo="/certifications"
		>
			<div className="flex flex-wrap gap-5 md:gap-7 isolate justify-center md:justify-start">
				<div
					className="grid rounded-4xl p-2.5 shadow-lg w-[180px] md:w-[210px] h-[240px] md:h-[300px] isolate"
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

				<NextActionCard slug={slug} />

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
									"text-left bg-white rounded-[2rem] flex flex-col gap-2 relative duration-300",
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
				title={titleQuery.data}
			/>
		</Layout>
	);
}
