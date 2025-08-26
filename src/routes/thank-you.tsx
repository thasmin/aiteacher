import { createFileRoute, Link } from "@tanstack/react-router";
import Layout from "../components/Layout";
import Logo from "../components/Logo";
import { stripedBorderStyle } from "../lib/clientUtils";

export const Route = createFileRoute("/thank-you")({
	component: ThankYou,
	validateSearch: (search: Record<string, unknown>) => {
		return {
			redirect: (search.redirect as string) || "/",
		};
	},
});

function ThankYou() {
	const { redirect } = Route.useSearch();

	return (
		<Layout>
			<div className="max-w-4xl mx-auto">
				<section className="text-center pt-8 pb-12 px-4">
					<Logo className="w-[80px] h-[80px] mx-auto mb-6" />

					<div className="flex justify-center gap-4 flex-wrap my-6">
						<Link
							to={redirect}
							className="group relative px-8 md:px-10 py-3 md:py-4 text-white rounded-full font-semibold text-lg md:text-xl flex items-center gap-3 bg-sky-dark hover:bg-sky transition-all duration-300 hover:scale-105 shadow-lg"
						>
							<span className="relative z-10">Back to Learning</span>
							<svg
								viewBox="0 0 20 20"
								fill="none"
								className="group-hover:translate-x-1 transition-transform duration-300 w-6 h-6"
							>
								<path
									d="M4 10H16M16 10L10 4M16 10L10 16"
									stroke="white"
									strokeWidth="2"
									strokeLinecap="round"
									strokeLinejoin="round"
								/>
							</svg>
						</Link>
					</div>

					<div
						className="bg-white p-8 md:p-12 rounded-3xl shadow-lg border-2 border-sage mb-8"
						style={stripedBorderStyle("sage")}
					>
						<div className="bg-white p-6 rounded-2xl">
							<div className="bg-green-100 w-20 h-20 rounded-full flex items-center justify-center mb-6 mx-auto">
								<svg
									className="w-10 h-10 text-green-600"
									viewBox="0 0 24 24"
									fill="none"
								>
									<path
										d="M9 12L11 14L15 10M21 12C21 16.9706 16.9706 21 12 21C7.02944 21 3 16.9706 3 12C3 7.02944 7.02944 3 12 3C16.9706 3 21 7.02944 21 12Z"
										stroke="currentColor"
										strokeWidth="2"
										strokeLinecap="round"
										strokeLinejoin="round"
									/>
								</svg>
							</div>

							<h1 className="text-3xl md:text-4xl font-bold mb-4 text-gray-900">
								Thank You for Your Purchase!
							</h1>

							<p className="text-xl text-gray-700 mb-8 leading-relaxed">
								Your payment has been processed successfully. You now have
								access to your AWS certification materials and can begin your
								learning journey.
							</p>

							<div className="flex justify-center items-center gap-6 text-sm text-gray-600 mb-8">
								<div className="flex items-center gap-2">
									<div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
									<span>Payment Confirmed</span>
								</div>
								<div className="flex items-center gap-2">
									<div className="w-2 h-2 bg-sky rounded-full animate-pulse delay-300" />
									<span>Access Granted</span>
								</div>
								<div className="flex items-center gap-2">
									<div className="w-2 h-2 bg-golden rounded-full animate-pulse delay-700" />
									<span>Ready to Learn</span>
								</div>
							</div>
						</div>
					</div>

					<div
						className="bg-white p-6 md:p-8 rounded-3xl shadow-lg border-2 border-sky mb-8"
						style={stripedBorderStyle("sky")}
					>
						<div className="bg-white p-4 md:p-6 rounded-2xl">
							<h2 className="text-2xl font-bold mb-4 text-gray-900">
								What's Next?
							</h2>

							<div className="flex justify-center gap-4 flex-wrap">
								<Link
									to={redirect}
									className="group relative px-8 md:px-10 py-3 md:py-4 text-white rounded-full font-semibold text-lg md:text-xl flex items-center gap-3 bg-sky-dark hover:bg-sky transition-all duration-300 hover:scale-105 shadow-lg"
								>
									<span className="relative z-10">Continue Learning</span>
									<svg
										viewBox="0 0 20 20"
										fill="none"
										className="group-hover:translate-x-1 transition-transform duration-300 w-6 h-6"
									>
										<path
											d="M4 10H16M16 10L10 4M16 10L10 16"
											stroke="white"
											strokeWidth="2"
											strokeLinecap="round"
											strokeLinejoin="round"
										/>
									</svg>
								</Link>

								<Link
									to="/certifications"
									className="px-8 md:px-10 py-3 md:py-4 border-2 border-sky-dark text-sky-dark rounded-full font-semibold text-lg md:text-xl hover:bg-sky-dark hover:text-white transition-all duration-300 transform hover:scale-105 shadow-md hover:shadow-lg"
								>
									Browse All Certifications
								</Link>
							</div>
						</div>
					</div>

					<div
						className="bg-white p-6 md:p-8 rounded-3xl shadow-lg border-2 border-golden"
						style={stripedBorderStyle("golden")}
					>
						<div className="bg-white p-4 md:p-6 rounded-2xl">
							<div className="bg-yellow-100 w-16 h-16 rounded-full flex items-center justify-center mb-4 mx-auto">
								<svg
									className="w-8 h-8 text-yellow-600"
									viewBox="0 0 24 24"
									fill="none"
								>
									<path
										d="M12 2L13.09 8.26L20 9L13.09 9.74L12 16L10.91 9.74L4 9L10.91 8.26L12 2Z"
										stroke="currentColor"
										strokeWidth="2"
										strokeLinecap="round"
										strokeLinejoin="round"
									/>
								</svg>
							</div>

							<h3 className="text-xl font-bold mb-3 text-gray-900">
								Pro Tips for Success
							</h3>

							<div className="text-left max-w-2xl mx-auto">
								<ul className="space-y-2 text-gray-700">
									<li className="flex items-start gap-3">
										<div className="w-2 h-2 bg-golden rounded-full mt-2 flex-shrink-0" />
										<span>
											Start with the chapter assessment to identify your
											knowledge gaps
										</span>
									</li>
									<li className="flex items-start gap-3">
										<div className="w-2 h-2 bg-golden rounded-full mt-2 flex-shrink-0" />
										<span>
											Focus on learning objectives where you scored below 90%
										</span>
									</li>
									<li className="flex items-start gap-3">
										<div className="w-2 h-2 bg-golden rounded-full mt-2 flex-shrink-0" />
										<span>
											Use the personalized flashcards to reinforce your learning
										</span>
									</li>
									<li className="flex items-start gap-3">
										<div className="w-2 h-2 bg-golden rounded-full mt-2 flex-shrink-0" />
										<span>
											Track your progress and revisit challenging topics
										</span>
									</li>
								</ul>
							</div>
						</div>
					</div>
				</section>
			</div>
		</Layout>
	);
}
