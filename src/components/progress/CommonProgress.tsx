import clsx from "clsx";
import LOLink from "./LOLink";

interface Props {
	data?: {
		lastActivity: {
			activity: "assessment" | "lesson";
			score: number | null;
			chapterName: string;
			chapterSlug: string;
			chapterHasAccess: boolean;
		};
		lastChapterLOs: {
			id: number;
			slug: string;
			name: string;
			score: number | null;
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
	if (!data) return null;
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
							"bg-gray-light/35": lo.score === null,
							"bg-sage/35": lo.score !== null && lo.score >= 90,
							"bg-coral/35": lo.score !== null && lo.score < 90,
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
						{lo.knowledgeGap && (!lo.score || lo.score < 90) && (
							<div className="mt-2">
								<div className="font-medium text-yellow-800 mb-1">
									Knowledge Gap:
								</div>
								<div className="prose-sm text-gray-600">{lo.knowledgeGap}</div>
							</div>
						)}
						{lo.score && lo.score >= 90 && (
							<div className="font-medium text-green-800">
								Complete! Great job.
							</div>
						)}

						{(lo.score === null || lo.score < 90) && (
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
		</div>
	);
};

export default CommonProgress;
