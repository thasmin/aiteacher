import clsx from "clsx";
import { properCase, scoreBG } from "../../lib/clientUtils";
import LOLink from "./LOLink";

interface Props {
	data?: {
		lastActivity: {
			activity: "assessment" | "evaluation";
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
			<div className="text-2xl font-bold mb-3">
				🎉 {properCase(data.lastActivity.activity)} finished
			</div>
			<div className="flex items-center mb-4">
				{data.lastActivity.score && (
					<div
						className={clsx(
							scoreBG(data.lastActivity.score),
							"text-black font-bold rounded-full w-16 h-16 flex items-center justify-center text-2xl mr-4",
						)}
					>
						{(data.lastActivity.score / 10).toFixed(0)}
					</div>
				)}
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
										"rounded-full w-10 h-10 flex items-center justify-center text-lg font-medium",
									)}
								>
									{(lo.score / 10).toFixed(0)}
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
