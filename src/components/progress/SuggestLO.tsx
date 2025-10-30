import LOLink from "./LOLink";

interface Props {
	data: {
		redo: boolean;
		sameChapter: boolean;
		chapterSlug: string;
		loSlug: string;
		loName: string;
		hasAccess: boolean;
		chapterName: string;
		common?: {
			lastActivity: {
				chapterName: string;
			};
		};
	};
	titleSlug: string;
	onShowPaywall: () => void;
}
const SuggestLO: React.FC<Props> = ({ data, titleSlug, onShowPaywall }) => {
	if (data.redo)
		return (
			<div className="mb-6">
				<div className="p-4 bg-[#FFE8E8] rounded-xl mb-4">
					<div className="text-lg">
						Your score on that last evaluation wasn't great. You might want to
						try it again.
					</div>
				</div>

				<LOLink
					titleSlug={titleSlug}
					chapterSlug={data.chapterSlug}
					loSlug={data.loSlug}
					hasAccess={data.hasAccess}
					className="px-5 py-3 bg-black text-white rounded-full inline-flex items-center gap-2"
					onShowPaywall={onShowPaywall}
				>
					Try Again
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
			</div>
		);

	if (data.sameChapter)
		return (
			<div className="mb-6 flex flex-col gap-4 items-start">
				<div className="text-lg">Next, we recommend working on</div>

				<LOLink
					titleSlug={titleSlug}
					chapterSlug={data.chapterSlug}
					loSlug={data.loSlug}
					hasAccess={data.hasAccess}
					className="text-xl font-bold"
					onShowPaywall={onShowPaywall}
				>
					{data.loName}
				</LOLink>

				<LOLink
					titleSlug={titleSlug}
					chapterSlug={data.chapterSlug}
					loSlug={data.loSlug}
					hasAccess={data.hasAccess}
					className="px-5 py-3 bg-black text-white rounded-full inline-flex items-center gap-2"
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
			</div>
		);

	return (
		<div className="mb-6">
			{data.common && (
				<div className="mb-4 text-lg">
					Great job! You've learned everything the{" "}
					{data.common.lastActivity.chapterName} chapter.
				</div>
			)}

			<div className="p-4 bg-[#F9F9F9] rounded-xl mb-4">
				<div className="text-lg mb-2">
					Returning to the {data.chapterName} chapter to work on:
				</div>
				<div className="text-xl font-medium">{data.loName}</div>
			</div>

			<LOLink
				titleSlug={titleSlug}
				chapterSlug={data.chapterSlug}
				loSlug={data.loSlug}
				hasAccess={data.hasAccess}
				className="px-5 py-3 bg-black text-white rounded-full inline-flex items-center gap-2"
				onShowPaywall={onShowPaywall}
			>
				Continue Learning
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
		</div>
	);
};

export default SuggestLO;
