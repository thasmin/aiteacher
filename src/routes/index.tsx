import { createFileRoute, Link } from "@tanstack/react-router";
import Layout from "../components/Layout";
import { stripedBorderStyle } from "../lib/clientUtils";

export const Route = createFileRoute("/")({
	component: Home,
	loader: async ({ context: { session } }) => {
		return { session };
	},
});

function Home() {
	const { session } = Route.useLoaderData();

	return (
		<Layout>
			<div className="max-w-6xl mx-auto">
				<section className="text-center py-12 px-4">
					<h1 className="text-4xl md:text-5xl font-bold mb-6">
						Master AWS Certification with
						<span className="bg-gradient-to-r from-blue-500 to-teal-400 bg-clip-text text-transparent">
							{" "}
							Confidence
						</span>
					</h1>
					<p className="text-xl md:text-2xl mb-8 max-w-3xl mx-auto text-gray-700">
						Learn exactly what you need to pass your AWS certification by
						focusing on your knowledge gaps
					</p>
					<div className="flex justify-center gap-3 md:gap-4 flex-wrap">
						<Link
							to="/titles"
							className="px-6 md:px-8 py-2 md:py-3 bg-black text-white rounded-full font-medium text-base md:text-lg flex items-center gap-2 hover:bg-gray-800 transition-colors"
						>
							Get Started
							<svg
								style={{ width: "1.25rem", height: "1.25rem" }}
								viewBox="0 0 20 20"
								fill="none"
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
						{!session && (
							<Link
								to="/login"
								className="px-6 md:px-8 py-2 md:py-3 border border-black text-black rounded-full font-medium text-base md:text-lg hover:bg-gray-100 transition-colors"
							>
								Sign In
							</Link>
						)}
					</div>
				</section>

				<section className="py-16 px-4">
					<h2 className="text-2xl md:text-3xl font-bold text-center mb-12">
						Why Our Approach Works
					</h2>

					<div className="grid sm:grid-cols-1 md:grid-cols-3 gap-6 md:gap-8 mb-16">
						<div
							className="bg-white p-4 md:p-6 rounded-3xl shadow-lg border-2 border-blue-500"
							style={stripedBorderStyle("#3B82F6")}
						>
							<div className="bg-white p-4 md:p-6 rounded-2xl h-full">
								<div className="bg-blue-100 w-12 h-12 md:w-16 md:h-16 rounded-full flex items-center justify-center mb-4 mx-auto">
									<svg
										style={{ width: "1.5rem", height: "1.5rem" }}
										viewBox="0 0 24 24"
										fill="none"
									>
										<path
											d="M9 5H7C5.89543 5 5 5.89543 5 7V19C5 20.1046 5.89543 21 7 21H17C18.1046 21 19 20.1046 19 19V7C19 5.89543 18.1046 5 17 5H15M9 5C9 6.10457 9.89543 7 11 7H13C14.1046 7 15 6.10457 15 5M9 5C9 3.89543 9.89543 3 11 3H13C14.1046 3 15 3.89543 15 5M12 12H15M12 16H15M9 12H9.01M9 16H9.01"
											stroke="currentColor"
											strokeWidth="2"
											strokeLinecap="round"
										/>
									</svg>
								</div>
								<h3 className="text-lg md:text-xl font-semibold mb-2 text-center">
									Personalized Assessments
								</h3>
								<p className="text-gray-600 text-center text-sm md:text-base">
									We identify your knowledge gaps through targeted assessments
									so you can focus on what matters.
								</p>
							</div>
						</div>

						<div
							className="bg-white p-4 md:p-6 rounded-3xl shadow-lg border-2 border-green-500"
							style={stripedBorderStyle("#10B981")}
						>
							<div className="bg-white p-4 md:p-6 rounded-2xl h-full">
								<div className="bg-green-100 w-12 h-12 md:w-16 md:h-16 rounded-full flex items-center justify-center mb-4 mx-auto">
									<svg
										style={{ width: "1.5rem", height: "1.5rem" }}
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
								<h3 className="text-lg md:text-xl font-semibold mb-2 text-center">
									Targeted Learning
								</h3>
								<p className="text-gray-600 text-center text-sm md:text-base">
									Study efficiently with content that addresses your specific
									weaknesses rather than reviewing everything.
								</p>
							</div>
						</div>

						<div
							className="bg-white p-4 md:p-6 rounded-3xl shadow-lg border-2 border-yellow-500"
							style={stripedBorderStyle("#F59E0B")}
						>
							<div className="bg-white p-4 md:p-6 rounded-2xl h-full">
								<div className="bg-yellow-100 w-12 h-12 md:w-16 md:h-16 rounded-full flex items-center justify-center mb-4 mx-auto">
									<svg
										style={{ width: "1.5rem", height: "1.5rem" }}
										viewBox="0 0 24 24"
										fill="none"
									>
										<path
											d="M12 8V12L15 15M21 12C21 16.9706 16.9706 21 12 21C7.02944 21 3 16.9706 3 12C3 7.02944 7.02944 3 12 3C16.9706 3 21 7.02944 21 12Z"
											stroke="currentColor"
											strokeWidth="2"
											strokeLinecap="round"
											strokeLinejoin="round"
										/>
									</svg>
								</div>
								<h3 className="text-lg md:text-xl font-semibold mb-2 text-center">
									Continuous Progress
								</h3>
								<p className="text-gray-600 text-center text-sm md:text-base">
									Track your improvement over time and get recommendations on
									what to study next.
								</p>
							</div>
						</div>
					</div>
				</section>

				<section className="py-16 px-4 mb-16">
					<h2 className="text-2xl md:text-3xl font-bold text-center mb-12">
						How It Works
					</h2>

					<div className="grid sm:grid-cols-1 md:grid-cols-2 gap-6 md:gap-8 max-w-5xl mx-auto">
						<div
							className="bg-white p-4 md:p-6 rounded-3xl shadow-lg border-2 border-blue-500"
							style={stripedBorderStyle("#3B82F6")}
						>
							<div className="bg-white p-4 md:p-6 rounded-2xl h-full">
								<div className="bg-blue-500 text-white w-12 h-12 md:w-16 md:h-16 rounded-full flex items-center justify-center mx-auto mb-4 md:mb-6 font-bold text-lg md:text-2xl">
									1
								</div>
								<h3 className="text-lg md:text-xl font-semibold mb-3 md:mb-4 text-center">
									Tell Us What You Know
								</h3>
								<p className="text-gray-700 text-center text-sm md:text-base">
									We've discussed the curriculum into chapters and learning
									objectives. Tell us everything you know about a chapter.
								</p>
							</div>
						</div>

						<div
							className="bg-white p-4 md:p-6 rounded-3xl shadow-lg border-2 border-green-500"
							style={stripedBorderStyle("#10B981")}
						>
							<div className="bg-white p-4 md:p-6 rounded-2xl h-full">
								<div className="bg-green-500 text-white w-12 h-12 md:w-16 md:h-16 rounded-full flex items-center justify-center mx-auto mb-4 md:mb-6 font-bold text-lg md:text-2xl">
									2
								</div>
								<h3 className="text-lg md:text-xl font-semibold mb-3 md:mb-4 text-center">
									Get Personalized Lessons
								</h3>
								<p className="text-gray-700 text-center text-sm md:text-base">
									Skip the learning objectives you already know. For the rest,
									get a personalized lesson and follow up questions.
								</p>
							</div>
						</div>

						<div
							className="bg-white p-4 md:p-6 rounded-3xl shadow-lg border-2 border-yellow-500"
							style={stripedBorderStyle("#F59E0B")}
						>
							<div className="bg-white p-4 md:p-6 rounded-2xl h-full">
								<div className="bg-yellow-500 text-white w-12 h-12 md:w-16 md:h-16 rounded-full flex items-center justify-center mx-auto mb-4 md:mb-6 font-bold text-lg md:text-2xl">
									3
								</div>
								<h3 className="text-lg md:text-xl font-semibold mb-3 md:mb-4 text-center">
									Review with Flashcards
								</h3>
								<p className="text-gray-700 text-center text-sm md:text-base">
									Review each chapter with flashcards. Some are for everyone and
									some are just for you.
								</p>
							</div>
						</div>

						<div
							className="bg-white p-4 md:p-6 rounded-3xl shadow-lg border-2 border-purple-500"
							style={stripedBorderStyle("#8B5CF6")}
						>
							<div className="bg-white p-4 md:p-6 rounded-2xl h-full">
								<div className="bg-purple-500 text-white w-12 h-12 md:w-16 md:h-16 rounded-full flex items-center justify-center mx-auto mb-4 md:mb-6 font-bold text-lg md:text-2xl">
									4
								</div>
								<h3 className="text-lg md:text-xl font-semibold mb-3 md:mb-4 text-center">
									Pass the Test
								</h3>
								<p className="text-gray-700 text-center text-sm md:text-base">
									Pass the test and get that raise.
								</p>
							</div>
						</div>
					</div>
				</section>

				<section className="text-center py-16 px-4 bg-gradient-to-r from-blue-500 to-teal-400 rounded-3xl mb-16 text-white">
					<h2 className="text-3xl font-bold mb-6">
						Ready to Pass Your AWS Certification?
					</h2>
					<p className="text-xl mb-8 max-w-2xl mx-auto">
						Stop wasting time studying material you already know. Focus on what
						you need to learn and pass your exam with confidence.
					</p>
					<a
						href="/titles"
						className="px-8 py-3 bg-white text-blue-600 rounded-full font-medium text-lg hover:bg-gray-100 transition-colors inline-flex items-center gap-2"
					>
						Explore Courses
						<svg
							viewBox="0 0 20 20"
							fill="none"
							style={{ width: "1.25rem", height: "1.25rem" }}
						>
							<path
								d="M4 10H16M16 10L10 4M16 10L10 16"
								stroke="currentColor"
								strokeWidth="2"
								strokeLinecap="round"
								strokeLinejoin="round"
							/>
						</svg>
					</a>
				</section>

				<section className="py-16 px-4">
					<h2 className="text-2xl md:text-3xl font-bold text-center mb-12">
						What Our Students Say
					</h2>

					<div className="grid sm:grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
						<div
							className="bg-white p-6 md:p-8 rounded-3xl shadow-lg border-2 border-orange-500"
							style={stripedBorderStyle("#F97316")}
						>
							<div className="bg-white p-4 md:p-6 rounded-2xl h-full">
								<div className="flex gap-2 text-yellow-400 mb-4 justify-center md:justify-start">
									<svg
										style={{ width: "1.25rem", height: "1.25rem" }}
										fill="currentColor"
										viewBox="0 0 20 20"
									>
										<path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118l-2.8-2.034c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
									</svg>
									<svg
										style={{ width: "1.25rem", height: "1.25rem" }}
										fill="currentColor"
										viewBox="0 0 20 20"
									>
										<path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118l-2.8-2.034c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
									</svg>
									<svg
										style={{ width: "1.25rem", height: "1.25rem" }}
										fill="currentColor"
										viewBox="0 0 20 20"
									>
										<path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118l-2.8-2.034c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
									</svg>
									<svg
										style={{ width: "1.25rem", height: "1.25rem" }}
										fill="currentColor"
										viewBox="0 0 20 20"
									>
										<path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118l-2.8-2.034c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
									</svg>
									<svg
										style={{ width: "1.25rem", height: "1.25rem" }}
										fill="currentColor"
										viewBox="0 0 20 20"
									>
										<path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118l-2.8-2.034c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
									</svg>
								</div>
								<p className="text-gray-600 mb-4 text-center md:text-left text-sm md:text-base">
									"The way this platform identified my knowledge gaps saved me
									at least 20 hours of study time. I passed my AWS Certified
									Cloud Practitioner exam on the first try!"
								</p>
								<div className="font-semibold text-center md:text-left">
									Michael T.
								</div>
							</div>
						</div>

						<div
							className="bg-white p-6 md:p-8 rounded-3xl shadow-lg border-2 border-pink-500"
							style={stripedBorderStyle("#EC4899")}
						>
							<div className="bg-white p-4 md:p-6 rounded-2xl h-full">
								<div className="flex gap-2 text-yellow-400 mb-4 justify-center md:justify-start">
									<svg
										style={{ width: "1.25rem", height: "1.25rem" }}
										fill="currentColor"
										viewBox="0 0 20 20"
									>
										<path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118l-2.8-2.034c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
									</svg>
									<svg
										style={{ width: "1.25rem", height: "1.25rem" }}
										fill="currentColor"
										viewBox="0 0 20 20"
									>
										<path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118l-2.8-2.034c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
									</svg>
									<svg
										style={{ width: "1.25rem", height: "1.25rem" }}
										fill="currentColor"
										viewBox="0 0 20 20"
									>
										<path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118l-2.8-2.034c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
									</svg>
									<svg
										style={{ width: "1.25rem", height: "1.25rem" }}
										fill="currentColor"
										viewBox="0 0 20 20"
									>
										<path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118l-2.8-2.034c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
									</svg>
									<svg
										style={{ width: "1.25rem", height: "1.25rem" }}
										fill="currentColor"
										viewBox="0 0 20 20"
									>
										<path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118l-2.8-2.034c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
									</svg>
								</div>
								<p className="text-gray-600 mb-4 text-center md:text-left text-sm md:text-base">
									"I struggled with traditional AWS study materials because they
									covered so much I already knew. This platform helped me focus
									only on what I needed to learn. Much more efficient!"
								</p>
								<div className="font-semibold text-center md:text-left">
									Sarah K.
								</div>
							</div>
						</div>
					</div>
				</section>
			</div>
		</Layout>
	);
}
