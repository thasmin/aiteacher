import { Link } from "@tanstack/react-router";
import { stripedBorderStyle } from "../lib/clientUtils";

interface Props {
	ctaText?: string;
	ctaHref?: string;
}

export default function PricingBanner({
	ctaText = "Choose your certification",
	ctaHref = "/certifications",
}: Props) {
	return (
		<div
			className="bg-white p-4 md:p-6 rounded-3xl shadow-lg border-2 border-orchid mb-8 mx-4"
			style={stripedBorderStyle("orchid")}
		>
			<div className="bg-orchid-lighter p-6 rounded-2xl text-center flex flex-col items-center justify-center max-w-full">
				<div className="inline-flex items-center gap-3 mb-4">
					<span className="text-lg font-bold text-orchid-dark">
						<span className=" animate-pulse">🎉</span> Special Launch Pricing
					</span>
				</div>
				<p className="text-xl font-semibold text-gray-800 mb-2">
					Get Your AWS Certification. Start with a Free Lesson.
				</p>
				<p className="text-gray-800 mb-2 max-w-lg">
					Stop wasting time studying what you already know. Choose your AWS
					certification, and we'll create a personalized study plan for your
					knowledge gaps.
				</p>
				<Link
					to={ctaHref}
					className="text-sm text-gray-600 border-2 border-orchid rounded-full py-2 px-4 md:px-12 mt-4 block mx-auto max-w-[300px] transition-all duration-200 hover:bg-orchid hover:text-white hover:border-orchid hover:scale-105 focus:outline-none focus:ring-2 focus:ring-orchid shadow-xl"
				>
					{ctaText}
				</Link>
			</div>
		</div>
	);
}
