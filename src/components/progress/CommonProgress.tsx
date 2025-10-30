import { useMutation } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import clsx from "clsx";
import { useState } from "react";
import { useTRPC } from "../../trpc/react";
import LOLink from "./LOLink";

interface Props {
	data?: {
		lastActivity: {
			activity: "lesson";
			isCompleted: boolean;
			chapterName: string;
			chapterSlug: string;
			chapterHasAccess: boolean;
			chapterId: number;
		};
		lastChapterLOs: {
			id: number;
			slug: string;
			name: string;
			isCompleted: boolean;
			knowledgeGap: string | null;
		}[];
	};
	titleSlug: string;
	onShowPaywall: () => void;
}
const CommonProgress: React.FC<Props> = ({
	data,
	titleSlug,
	onShowPaywall,
}) => {
	const trpc = useTRPC();
	const router = useRouter();
	const [isGeneratingReview, setIsGeneratingReview] = useState(false);

	const generateReviewMutation = useMutation({
		...trpc.chapters.generateChapterReview.mutationOptions({
			onMutate: () => setIsGeneratingReview(true),
			onSuccess: () => {
				setIsGeneratingReview(false);
				router.navigate({
					to: "/certification/$titleSlug/chapter/$chapterSlug/review",
					params: {
						titleSlug,
						chapterSlug: data?.lastActivity.chapterSlug ?? "",
					},
				});
			},
			onError: () => {
				setIsGeneratingReview(false);
			},
		}),
	});

	if (!data) return null;

	const allLOsCompleted = data.lastChapterLOs.every((lo) => lo.isCompleted);

	return (
		<div>
			<div className="text-lg font-medium mb-3">
				Here's your progress so far on the{" "}
				<b>{data.lastActivity.chapterName}</b> chapter:
			</div>

			<ul className="space-y-3">
				{data.lastChapterLOs.map((lo) => (
					<li
						key={lo.id}
						className={clsx("flex flex-col gap-3 items-start p-3 rounded-xl", {
							"bg-gray-light/35": !lo.isCompleted,
							"bg-sage/35": lo.isCompleted,
						})}
					>
						<LOLink
							titleSlug={titleSlug}
							chapterSlug={data.lastActivity.chapterSlug}
							loSlug={lo.slug}
							hasAccess={data.lastActivity.chapterHasAccess}
							className="font-medium hover:underline text-xl"
							onShowPaywall={onShowPaywall}
						>
							{lo.name}
						</LOLink>
						{lo.knowledgeGap && !lo.isCompleted && (
							<div className="mt-2">
								<div className="font-medium text-yellow-800 mb-1">
									Knowledge Gap:
								</div>
								<div className="prose-sm text-gray-600">{lo.knowledgeGap}</div>
							</div>
						)}
						{lo.isCompleted && (
							<div className="font-medium text-green-800 flex items-center gap-2">
								<svg
									className="w-5 h-5"
									fill="currentColor"
									viewBox="0 0 20 20"
								>
									<title>Checkmark</title>
									<path
										fillRule="evenodd"
										d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
										clipRule="evenodd"
									/>
								</svg>
								Complete
							</div>
						)}

						{!lo.isCompleted && (
							<LOLink
								titleSlug={titleSlug}
								chapterSlug={data.lastActivity.chapterSlug}
								loSlug={lo.slug}
								hasAccess={data.lastActivity.chapterHasAccess}
								className="rounded-full bg-gray-dark px-4 py-2 text-white flex items-center gap-2"
								onShowPaywall={onShowPaywall}
							>
								Start Learning
								<svg className="w-5 h-5 fill-none" viewBox="0 0 25 26">
									<title>Arrow right</title>
									<path
										d="M14.1128 6.30966L20.5311 13.5381M20.5311 13.5381L13.6242 20.3011M20.5311 13.5381L4.54086 12.9797"
										stroke="white"
										strokeWidth="2"
										strokeLinecap="round"
										strokeLinejoin="round"
									/>
								</svg>
							</LOLink>
						)}
					</li>
				))}
			</ul>

			{allLOsCompleted && data.lastActivity.chapterHasAccess && (
				<div className="mt-4 p-4 bg-green-50 border border-green-200 rounded-lg">
					<div className="text-lg font-semibold text-green-900 mb-2">
						Chapter Complete!
					</div>
					<div className="text-green-800 mb-3">
						You've completed all learning objectives for this chapter. Test your
						overall understanding with a chapter review.
					</div>
					<button
						type="button"
						onClick={() =>
							generateReviewMutation.mutate({
								chapterId: data.lastActivity.chapterId,
							})
						}
						disabled={isGeneratingReview}
						className="px-6 py-3 bg-green-700 hover:bg-green-800 text-white rounded-lg font-semibold disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
					>
						{isGeneratingReview ? (
							<>
								<svg
									className="animate-spin h-5 w-5"
									fill="none"
									viewBox="0 0 24 24"
								>
									<circle
										className="opacity-25"
										cx="12"
										cy="12"
										r="10"
										stroke="currentColor"
										strokeWidth="4"
									/>
									<path
										className="opacity-75"
										fill="currentColor"
										d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
									/>
								</svg>
								Generating Review...
							</>
						) : (
							<>
								Start Chapter Review
								<svg className="w-5 h-5 fill-none" viewBox="0 0 25 26">
									<title>Arrow right</title>
									<path
										d="M14.1128 6.30966L20.5311 13.5381M20.5311 13.5381L13.6242 20.3011M20.5311 13.5381L4.54086 12.9797"
										stroke="white"
										strokeWidth="2"
										strokeLinecap="round"
										strokeLinejoin="round"
									/>
								</svg>
							</>
						)}
					</button>
				</div>
			)}
		</div>
	);
};

export default CommonProgress;
