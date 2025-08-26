import { createFileRoute, Link } from "@tanstack/react-router";
import Layout from "../components/Layout";
import Logo from "../components/Logo";
import { stripedBorderStyle } from "../lib/clientUtils";

export const Route = createFileRoute("/launch")({
	component: HomeAlt,
	loader: async ({ context: { session } }) => {
		return { session };
	},
});

function HomeAlt() {
	return (
		<Layout>
			<div className="max-w-5xl mx-auto">
				{/* Pricing Banner */}
				<div
					className="bg-white p-4 md:p-6 rounded-3xl shadow-lg border-2 border-sage mb-8 mx-4"
					style={stripedBorderStyle("sage")}
				>
					<div className="bg-green-50 p-6 rounded-2xl text-center">
						<div className="inline-flex items-center gap-3 mb-4">
							<div className="w-3 h-3 bg-green-500 rounded-full animate-pulse" />
							<span className="text-lg font-bold text-green-800">
								🎉 Special Launch Pricing
							</span>
						</div>
						<p className="text-xl font-semibold text-gray-800 mb-2">
							First 2 lessons FREE • Then $75/month or $100 for each
							certification
						</p>
						<p className="text-sm text-gray-600">
							Start learning immediately with no upfront cost
						</p>
					</div>
				</div>

				{/* Hero Section - More Focused */}
				<section className="text-center pt-4 pb-8 px-4">
					<div className="mb-8">
						<div className="inline-flex items-center gap-3 px-6 py-3 bg-green-50 border-2 border-green-200 rounded-full mb-6">
							<div className="w-3 h-3 bg-green-500 rounded-full animate-pulse" />
							<span className="text-lg font-bold text-green-800">
								🚀 Now Available - Start Learning Today!
							</span>
						</div>
					</div>

					<Logo className="w-[80px] h-[80px] mx-auto mb-6" />

					<h1 className="text-5xl md:text-6xl font-bold mb-6 bg-gradient-to-r from-sky-600 to-sky-800 bg-clip-text text-transparent">
						Pass Your AWS Exam
					</h1>

					<h2 className="text-2xl md:text-3xl font-semibold mb-6 text-gray-800">
						With Personalized Learning
					</h2>

					<p className="text-xl md:text-2xl mb-8 max-w-3xl mx-auto text-gray-700 leading-relaxed">
						Skip what you already know. Focus only on your knowledge gaps.
						<span className="font-bold text-sky-700">
							Get certified faster.
						</span>
					</p>

					<div className="mb-8">
						<Link
							to="/certifications"
							className="group relative px-8 md:px-10 py-3 md:py-4 text-white rounded-full font-semibold text-lg md:text-xl flex items-center gap-3 bg-sky-dark hover:bg-sky transition-all duration-300 hover:scale-105 shadow-lg mx-auto w-fit"
						>
							<span className="relative z-10">🚀 Start Learning Now</span>
							<svg
								viewBox="0 0 20 20"
								fill="none"
								className="group-hover:translate-x-1 transition-transform duration-300"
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
						<p className="text-sm text-gray-600 mt-3">
							Start your AWS certification journey today
						</p>
					</div>

					{/* Social Proof */}
					<div className="flex justify-center items-center gap-8 text-sm text-gray-600 flex-wrap">
						<div className="flex items-center gap-2">
							<span className="text-2xl">💰</span>
							<span>
								<strong>$120k+</strong> avg salary
							</span>
						</div>
						<div className="flex items-center gap-2">
							<span className="text-2xl">⚡</span>
							<span>
								<strong>Smart</strong> study approach
							</span>
						</div>
						<div className="flex items-center gap-2">
							<span className="text-2xl">🎯</span>
							<span>
								<strong>Targeted</strong> learning
							</span>
						</div>
					</div>
				</section>

				{/* Problem/Solution Section */}
				<section className="py-16 px-4">
					<div className="max-w-4xl mx-auto">
						<div className="text-center mb-12">
							<h2 className="text-3xl md:text-4xl font-bold mb-6 text-gray-900">
								Stop Wasting Time on What You Already Know
							</h2>
							<p className="text-xl text-gray-700 leading-relaxed">
								Traditional AWS study materials make you review everything. We
								identify your knowledge gaps so you study only what you need.
							</p>
						</div>

						<div className="grid md:grid-cols-2 gap-8 mb-12">
							{/* Problem */}
							<div
								className="bg-red-50 p-8 rounded-3xl border-2 border-red-200"
								style={stripedBorderStyle("coral")}
							>
								<div className="bg-red-50 p-6 rounded-2xl">
									<div className="text-center mb-6">
										<div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
											<span className="text-3xl">😤</span>
										</div>
										<h3 className="text-2xl font-bold text-red-800 mb-4">
											The Old Way
										</h3>
									</div>
									<ul className="space-y-3 text-gray-700">
										<li className="flex items-start gap-3">
											<span className="text-red-500 mt-1">❌</span>
											<span>Study 200+ hours of material</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-red-500 mt-1">❌</span>
											<span>Review concepts you already know</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-red-500 mt-1">❌</span>
											<span>Generic study plans for everyone</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-red-500 mt-1">❌</span>
											<span>High failure rates on first attempt</span>
										</li>
									</ul>
								</div>
							</div>

							{/* Solution */}
							<div
								className="bg-green-50 p-8 rounded-3xl border-2 border-green-200"
								style={stripedBorderStyle("sage")}
							>
								<div className="bg-green-50 p-6 rounded-2xl">
									<div className="text-center mb-6">
										<div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
											<span className="text-3xl">🚀</span>
										</div>
										<h3 className="text-2xl font-bold text-green-800 mb-4">
											Our Way
										</h3>
									</div>
									<ul className="space-y-3 text-gray-700">
										<li className="flex items-start gap-3">
											<span className="text-green-500 mt-1">✅</span>
											<span>Focus on your knowledge gaps</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-green-500 mt-1">✅</span>
											<span>Skip what you already know</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-green-500 mt-1">✅</span>
											<span>Personalized to your experience</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-green-500 mt-1">✅</span>
											<span>AI-powered study recommendations</span>
										</li>
									</ul>
								</div>
							</div>
						</div>

						<div className="text-center">
							<Link
								to="/certifications"
								className="group relative px-8 md:px-10 py-3 md:py-4 text-white rounded-full font-semibold text-lg md:text-xl flex items-center gap-3 bg-green-600 hover:bg-green-500 transition-all duration-300 hover:scale-105 shadow-lg mx-auto w-fit"
							>
								<span className="relative z-10">Explore Certifications</span>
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
					</div>
				</section>

				{/* Benefits Section - More Direct */}
				<section className="py-16 px-4">
					<div className="max-w-4xl mx-auto text-center">
						<h2 className="text-3xl md:text-4xl font-bold mb-12 text-gray-900">
							Why AWS Certification Changes Everything
						</h2>

						<div className="grid sm:grid-cols-1 md:grid-cols-3 gap-8 mb-12">
							<div className="text-center">
								<div className="text-6xl mb-4">💰</div>
								<h3 className="text-2xl font-bold mb-3 text-gray-900">
									$130k+ Salary
								</h3>
								<p className="text-gray-600">
									AWS certified professionals earn 20-30% more than
									non-certified peers
								</p>
							</div>

							<div className="text-center">
								<div className="text-6xl mb-4">🚀</div>
								<h3 className="text-2xl font-bold mb-3 text-gray-900">
									Career Boost
								</h3>
								<p className="text-gray-600">
									Unlock senior roles in cloud architecture and solutions
									engineering
								</p>
							</div>

							<div className="text-center">
								<div className="text-6xl mb-4">🔮</div>
								<h3 className="text-2xl font-bold mb-3 text-gray-900">
									Future-Proof
								</h3>
								<p className="text-gray-600">
									Master the most in-demand cloud platform used by millions
								</p>
							</div>
						</div>

						<div className="bg-gradient-to-r from-sky-50 to-blue-50 p-8 rounded-3xl border-2 border-sky-200 mb-8">
							<h3 className="text-2xl font-bold mb-4 text-gray-900">
								🎯 Ready to Get Certified?
							</h3>
							<p className="text-lg text-gray-700 mb-6">
								Join thousands of professionals who have accelerated their
								careers with AWS certification
							</p>
							<Link
								to="/certifications"
								className="group relative px-8 md:px-10 py-3 md:py-4 text-white rounded-full font-semibold text-lg md:text-xl flex items-center gap-3 bg-sky-dark hover:bg-sky transition-all duration-300 hover:scale-105 shadow-lg mx-auto w-fit"
							>
								<span className="relative z-10">
									🔥 View All Certifications
								</span>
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
					</div>
				</section>

				{/* Testimonials - Shorter */}
				<section className="py-16 px-4">
					<div className="max-w-4xl mx-auto">
						<h2 className="text-3xl font-bold text-center mb-12 text-gray-900">
							Get Certified Faster with Our Approach
						</h2>

						<div className="grid md:grid-cols-2 gap-8 mb-12">
							<div className="bg-white p-6 rounded-3xl shadow-lg border-2 border-sky-200">
								<div className="flex gap-2 text-yellow-400 mb-4">
									{[...Array(5)].map((_, i) => (
										<svg
											key={i}
											className="w-5 h-5"
											fill="currentColor"
											viewBox="0 0 20 20"
										>
											<path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118l-2.8-2.034c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
										</svg>
									))}
								</div>
								<p className="text-gray-700 mb-4">
									"Passed my Solutions Architect exam in just 6 weeks instead of
									6 months. The personalized approach saved me so much time!"
								</p>
								<div className="font-semibold">Sarah Chen, DevOps Engineer</div>
							</div>

							<div className="bg-white p-6 rounded-3xl shadow-lg border-2 border-green-200">
								<div className="flex gap-2 text-yellow-400 mb-4">
									{[...Array(5)].map((_, i) => (
										<svg
											key={i}
											className="w-5 h-5"
											fill="currentColor"
											viewBox="0 0 20 20"
										>
											<path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118l-2.8-2.034c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
										</svg>
									))}
								</div>
								<p className="text-gray-700 mb-4">
									"Got a $25k raise after getting certified. This platform made
									it possible by focusing on exactly what I needed to learn."
								</p>
								<div className="font-semibold">
									Marcus Rodriguez, Cloud Engineer
								</div>
							</div>
						</div>

						<div className="text-center">
							<p className="text-xl text-gray-700 mb-6">
								Don't wait. Your career advancement starts here.
							</p>
							<Link
								to="/certifications"
								className="group relative px-8 md:px-10 py-3 md:py-4 text-white rounded-full font-semibold text-lg md:text-xl flex items-center gap-3 bg-purple-600 hover:bg-purple-500 transition-all duration-300 hover:scale-105 shadow-lg mx-auto w-fit"
							>
								<span className="relative z-10">Start My Journey</span>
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
							<p className="text-sm text-gray-500 mt-3">
								Available now - start learning immediately
							</p>
						</div>
					</div>
				</section>
			</div>
		</Layout>
	);
}
