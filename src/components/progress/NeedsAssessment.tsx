import { Link } from "@tanstack/react-router";

interface Props {
	data: {
		chapterName: string;
		chapterSlug: string;
	};
	titleSlug: string;
}
const NeedsAssessment: React.FC<Props> = ({ data, titleSlug }) => {
	return (
		<div>
			<div className="text-xl font-bold mb-4">Ready to start learning?</div>
			<div className="mb-6 text-lg">
				You should begin by assessing your knowledge about {data.chapterName}.
			</div>
			<Link
				className="px-5 py-3 bg-black text-white rounded-full inline-flex items-center gap-2"
				to="/certification/$titleSlug/chapter/$chapterSlug"
				params={{ titleSlug, chapterSlug: data.chapterSlug }}
			>
				Start Assessment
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

export default NeedsAssessment;
