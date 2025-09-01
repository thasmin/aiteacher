import { Link } from "@tanstack/react-router";

interface Props {
	titleSlug: string;
}
const AllDone: React.FC<Props> = ({ titleSlug }) => {
	return (
		<div>
			<div className="text-xl font-bold mb-4">Course Complete! 🎉</div>
			<div className="mb-6 text-lg">
				Congratulations! You've learned everything you need to and are ready to
				take the test!
			</div>

			<Link
				to="/certification/$slug"
				params={{ slug: titleSlug }}
				className="px-5 py-3 bg-black text-white rounded-full inline-flex items-center gap-2"
			>
				Return to Course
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
export default AllDone;
