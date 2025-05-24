import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import clsx from "clsx";
import { useState } from "react";
import { z } from "zod";
import Folder from "../components/Folder";
import Layout from "../components/Layout";
import Paywall from "../components/Paywall";
import TitlePopupContent from "../components/TitlePopupContent";
import { getSession } from "../lib/auth";
import { loadSession } from "../lib/authClient";
import { scoreToGrade } from "../lib/clientUtils";
import { titleQueryOptions } from "../lib/queries";
import { getTitleAssessments } from "../lib/shared/titles";

const loadIndexAssessments = createServerFn({ method: "GET" })
	.validator((slug: string) => slug)
	.handler(async ({ data: slug }) => {
		const session = await getSession();
		if (!session) return [];
		return getTitleAssessments(slug);
	});

const assessmentsQueryOptions = (slug: string) => ({
	queryKey: ["title", slug, "assessments"],
	queryFn: () => loadIndexAssessments({ data: slug }),
	enabled: !!slug,
});

export const Route = createFileRoute("/title/$slug")({
	component: RouteComponent,
	params: z.object({ slug: z.string() }),
	loader: async ({ context: { queryClient }, params }) => {
		const session = await loadSession();
		if (!session) throw redirect({ href: "/login" });
		await Promise.all([
			queryClient.ensureQueryData(titleQueryOptions(params.slug)),
			queryClient.ensureQueryData(assessmentsQueryOptions(params.slug)),
		]);
		return { session };
	},
});

function RouteComponent() {
	const params = Route.useParams();
	const { session } = Route.useLoaderData();
	const titleQuery = useQuery(titleQueryOptions(params.slug));
	const assessmentsQuery = useQuery(assessmentsQueryOptions(params.slug));

	const [showPaywall, setShowPaywall] = useState(false);

	const [selectedChapterId, setSelectedChapterId] = useState<number>(-1);
	const [chapterRect, setChapterRect] = useState<DOMRect | null>(null);
	const handleSelectChapter = (chapterId: number) => {
		setSelectedChapterId(chapterId);
		const el = document.getElementById(`chapter-${chapterId}`);
		if (!el) return;
		setChapterRect(el.getBoundingClientRect());
	};

	if (!session) return null;

	return (
		<Layout title={titleQuery.data?.name}>
			<div className="flex flex-wrap gap-5 md:gap-7 isolate justify-center md:justify-start">
				<Folder
					className="z-10"
					viewTransitionName="folder"
					colorClassName="fill-[#F0FFD1]"
					label={titleQuery.data?.name}
				/>
				{assessmentsQuery.data?.map((chapter, index) => (
					<Dialog.Root
						key={chapter.id}
						onOpenChange={(open) => {
							if (!open) {
								setSelectedChapterId(-1);
								setChapterRect(null);
							}
						}}
					>
						<Dialog.Trigger asChild>
							<button
								type="button"
								onClick={() => handleSelectChapter(chapter.id)}
								id={`chapter-${chapter.id}`}
								style={{ viewTransitionName: `chapter-${index}` }}
								className={clsx(
									"w-[160px] md:w-[200px] h-[240px] md:h-[300px]",
									"px-3 md:px-6 py-5 md:py-10",
									"text-left bg-white rounded-[2rem] flex flex-col gap-2 relative transition-all",
									{ "opacity-0": selectedChapterId === chapter.id },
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
								{chapter.hasAccess && chapter.score && (
									<div className="absolute top-2 right-2 w-11 h-11 rounded-full text-2xl bg-[#EEFFCB] flex items-center justify-center">
										{scoreToGrade(+chapter.score)}
									</div>
								)}
								<div className="text-xs">Chapter {index + 1}</div>
								<div className="font-semibold text-sm">{chapter.name}</div>
								<div className="mt-2 text-sm">{chapter.description}</div>
							</button>
						</Dialog.Trigger>
						<Dialog.Portal>
							<Dialog.Overlay className="fixed inset-0 bg-black/10 backdrop-blur" />
							<Dialog.Content>
								<Dialog.Title className="sr-only">Title details</Dialog.Title>
								<TitlePopupContent
									chapter={chapter}
									sourceRect={chapterRect}
									onShowPaywall={() => setShowPaywall(true)}
								/>
							</Dialog.Content>
						</Dialog.Portal>
					</Dialog.Root>
				))}
			</div>

			<Paywall
				show={showPaywall}
				onClose={() => setShowPaywall(false)}
				titleName={titleQuery.data?.name}
			/>
		</Layout>
	);
}
