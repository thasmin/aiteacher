import { Link } from "@tanstack/react-router";
import { stripedBorderStyle } from "../lib/clientUtils";

export default function PricingBanner() {
	return (
		<div
			className="bg-white p-4 md:p-6 rounded-3xl shadow-lg border-2 border-orchid mb-8 mx-4"
			style={stripedBorderStyle("orchid")}
		>
			<div className="bg-orchid-lighter p-6 rounded-2xl text-center">
				<div className="inline-flex items-center gap-3 mb-4">
					<span className="text-lg font-bold text-orchid-dark">
						<span className=" animate-pulse">🎉</span> Special Launch Pricing
					</span>
				</div>
				<p className="text-xl font-semibold text-gray-800 mb-2">
					First lesson FREE &mdash; See if it's right for you
				</p>
				<p className="font-semibold text-gray-800 mb-2">
					Then $75/month or $100 for each certification
				</p>
				<Link
					to="/certifications"
					className="text-sm text-gray-600 border-2 border-orchid rounded-full p-2 mt-4 block mx-auto max-w-[300px] transition-colors duration-200 hover:bg-orchid hover:text-white hover:border-orchid focus:outline-none focus:ring-2 focus:ring-orchid"
				>
					Start learning immediately
				</Link>
			</div>
		</div>
	);
}
