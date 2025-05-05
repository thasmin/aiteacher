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
import { getSession } from "../lib/auth";
import { loadSession } from "../lib/authClient";
import { scoreToGrade } from "../lib/clientUtils";
import TitlePopupContent from "../lib/components/TitlePopupContent";
import { titleQueryOptions } from "../lib/queries";
import { getTitleAssessments } from "../lib/shared/titles";

const loadIndexAssessments = createServerFn({ method: "GET" })
	.validator((titleId: number) => titleId)
	.handler(async ({ data: titleId }) => {
		const session = await getSession();
		if (!session) return [];
		return getTitleAssessments(titleId);
	});

const assessemntsQueryOptions = (titleId: number) => ({
	queryKey: ["title", titleId, "assessments"],
	queryFn: () => loadIndexAssessments({ data: titleId }),
	enabled: !!titleId,
});

export const Route = createFileRoute("/title/$titleId")({
	component: RouteComponent,
	params: z.object({ titleId: z.coerce.number() }),
	loader: async ({ context: { queryClient }, params }) => {
		const session = await loadSession();
		if (!session) throw redirect({ href: "/login" });
		await queryClient.ensureQueryData(assessemntsQueryOptions(params.titleId));
		return { session };
	},
});

function RouteComponent() {
	const params = Route.useParams();
	const { session } = Route.useLoaderData();
	const titleQuery = useQuery(titleQueryOptions(params.titleId));
	const assessmentsQuery = useQuery(assessemntsQueryOptions(params.titleId));

	const [showPaywall, setShowPaywall] = useState(false);

	const progressMax = (assessmentsQuery.data?.length ?? 0) * 100;
	const progressValue = (assessmentsQuery.data ?? [])
		.map((a) => (a.score ? +a.score : 0))
		.reduce((a, b) => a + b, 0);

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
		<Layout>
			<h1 className="text-2xl">{titleQuery.data?.name} Progress</h1>
			<p>
				Each chapter starts with a question for you to show what you know. We'll
				create lessons to round out your knowledge.
			</p>

			<div className="flex flex-wrap gap-7 isolate">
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
									"text-left w-[200px] h-[300px] px-6 py-10 bg-white rounded-[2rem] flex flex-col gap-2 relative transition-all",
									{ "opacity-0": selectedChapterId === chapter.id },
								)}
							>
								{chapter.score && (
									<div className="absolute top-1 right-1 w-11 h-11 rounded-full text-2xl bg-[#EEFFCB] flex items-center justify-center">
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
