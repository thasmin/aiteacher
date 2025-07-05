import clsx from "clsx";
import { properCase, scoreBG } from "../../lib/clientUtils";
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
			<div className="text-2xl font-bold mb-3 flex gap-2">
				<div>🎉 {properCase(data.lastActivity.activity)} finished!</div>
				{(data.lastActivity.score ?? 0) > 90 && <div>Great job!</div>}
			</div>

			<div className="text-lg font-medium mb-3">
				Here's your progress so far on the{" "}
				<b>{data.lastActivity.chapterName}</b> chapter:
			</div>

			<ul className="space-y-3">
				{data.lastChapterLOs.map((lo) => (
					<li
						key={lo.id}
						className="flex items-center p-3 bg-[#F9F9F9] rounded-xl hover:bg-[#F3F3F3] transition-colors"
					>
						<div className="mr-3">
							{lo.score && lo.score >= 90 ? (
								<div
									className={clsx(
										scoreBG(lo.score),
										"rounded-full w-10 h-10 flex items-center justify-center",
									)}
								>
									<svg width="18" height="17" viewBox="0 0 18 17" fill="none">
										<title>check</title>
										<path
											d="M4.04654 8.30516L7.48577 12.1362L14.5975 5.24812"
											stroke="black"
											strokeWidth="1.33"
											strokeLinecap="round"
											strokeLinejoin="round"
										/>
									</svg>
								</div>
							) : lo.score ? (
								<div
									className={clsx(
										scoreBG(lo.score),
										"rounded-full w-10 h-10 flex items-center justify-center",
									)}
								>
									<svg width="24" height="24" viewBox="0 0 528 528">
										<path d="M232,5v41c0,5.07-4,9-9,10.59c-111,19-196,117-196,233c0,131,106,237,237,237c131,0,237-106,237-237c0-12-10-22.95-22.95-22.95s-22.95,10-22.95,22.95c0,105-85,191-191,191c-105,0-191-85-191-191c0-91,64-168,150-187c4-1,9,2,9,7v36c0,5.07,3,6,7,3l84-69c3-3.21,3-8,0-11L239,1C235.51-1,232-0,232,5z" />
									</svg>
								</div>
							) : (
								<div className="bg-[#F1F1F1] rounded-full w-10 h-10 flex items-center justify-center">
									<div className="rounded-full w-2 h-2 bg-[#8B9296]" />
								</div>
							)}
						</div>
						<LOLink
							titleSlug={titleSlug}
							chapterSlug={data.lastActivity.chapterSlug}
							loSlug={lo.slug}
							hasAccess={data.lastActivity.chapterHasAccess}
							className="font-medium hover:underline"
							onShowPaywall={onShowPaywall}
						>
							{lo.name}
						</LOLink>
					</li>
				))}
			</ul>
		</div>
	);
};

export default CommonProgress;
