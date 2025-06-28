import { Link } from "@tanstack/react-router";

interface Props {
	data: {
		common: {
			lastActivity: {
				activity: "assessment" | "evaluation";
			};
		};
		chapterName: string;
		chapterSlug: string;
	};
	titleSlug: string;
}
const SuggestAssignment = ({ data, titleSlug }: Props) => {
	return (
		<div>
			<div className="text-xl font-bold mb-4">
				Let's go to the next chapter.
			</div>

			{data.common.lastActivity.activity === "assessment" && (
				<div className="mb-4 text-lg">
					Great job! It looks like you already understand the learning
					objectives in this chapter.
				</div>
			)}

			{data.common.lastActivity.activity === "evaluation" && (
				<div className="mb-4 text-lg">
					Great job! You've learned all about the learning objectives in this
					chapter.
				</div>
			)}

			<div className="p-4 bg-[#F9F9F9] rounded-xl mb-6">
				<div className="text-xl mb-2">The next chapter to study is</div>
				<div className="text-lg font-bold">{data.chapterName}</div>
			</div>

			<Link
				className="px-5 py-3 bg-black text-white rounded-full inline-flex items-center gap-2"
				to="/title/$titleSlug/chapter/$chapterSlug"
				params={{ titleSlug, chapterSlug: data.chapterSlug }}
			>
				Start Chapter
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
			</Link>
		</div>
	);
};
export default SuggestAssignment;
