import { createFileRoute, Link } from "@tanstack/react-router";
import Layout from "../components/Layout";
import Logo from "../components/Logo";
import { stripedBorderStyle } from "../lib/clientUtils";

export const Route = createFileRoute("/guide")({
	component: GuideComponent,
	loader: async ({ context: { session } }) => {
		return { session };
	},
});

function GuideComponent() {
	return (
		<Layout>
			<div className="max-w-6xl mx-auto">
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

				{/* Hero Section */}
				<section className="text-center pt-4 pb-8 px-4">
					<div className="mb-8">
						<div className="inline-flex items-center gap-3 px-6 py-3 bg-sky-50 border-2 border-sky-200 rounded-full mb-6">
							<div className="w-3 h-3 bg-sky-500 rounded-full animate-pulse" />
							<span className="text-lg font-bold text-sky-800">
								🤖 AI-Powered Learning Available Now
							</span>
						</div>
					</div>

					<Logo className="w-[100px] h-[100px] mx-auto mb-6" />

					<h1 className="text-5xl md:text-6xl font-bold mb-6 bg-gradient-to-r from-sky-600 to-sky-800 bg-clip-text text-transparent">
						Learn Smarter with AI
					</h1>

					<h2 className="text-2xl md:text-3xl font-semibold mb-6 text-gray-800">
						Personalized Education That Adapts to You
					</h2>

					<p className="text-xl md:text-2xl mb-8 max-w-4xl mx-auto text-gray-700 leading-relaxed">
						Discover the revolutionary approach to learning that
						<span className="font-bold text-sky-700">
							{" "}
							reads your mind, fills your gaps,{" "}
						</span>
						and accelerates your success like never before.
					</p>

					<div className="mb-8">
						<Link
							to="/certifications"
							className="group relative px-8 md:px-10 py-3 md:py-4 text-white rounded-full font-semibold text-lg md:text-xl flex items-center gap-3 bg-sky-dark hover:bg-sky transition-all duration-300 hover:scale-105 shadow-lg mx-auto w-fit"
						>
							<span className="relative z-10">🚀 Experience AI Learning</span>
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
						<p className="text-sm text-gray-600 mt-3">
							Start your personalized AI learning journey today
						</p>
					</div>

					{/* Key Benefits */}
					<div className="flex justify-center items-center gap-8 text-sm text-gray-600 flex-wrap">
						<div className="flex items-center gap-2">
							<span className="text-2xl">🧠</span>
							<span>
								<strong>AI-Powered</strong> insights
							</span>
						</div>
						<div className="flex items-center gap-2">
							<span className="text-2xl">⚡</span>
							<span>
								<strong>10x Faster</strong> learning
							</span>
						</div>
						<div className="flex items-center gap-2">
							<span className="text-2xl">🎯</span>
							<span>
								<strong>100%</strong> personalized
							</span>
						</div>
					</div>
				</section>

				{/* Why AI Learning is Revolutionary */}
				<section className="py-16 px-4">
					<div className="max-w-5xl mx-auto">
						<div className="text-center mb-12">
							<h2 className="text-3xl md:text-4xl font-bold mb-6 text-gray-900">
								Why AI Learning Changes Everything
							</h2>
							<p className="text-xl text-gray-700 leading-relaxed">
								Traditional learning treats everyone the same. AI learning
								treats you like the unique learner you are.
							</p>
						</div>

						<div className="grid md:grid-cols-2 gap-8 mb-12">
							{/* Traditional Learning */}
							<div
								className="bg-red-50 p-8 rounded-3xl border-2 border-red-200"
								style={stripedBorderStyle("coral")}
							>
								<div className="bg-red-50 p-6 rounded-2xl">
									<div className="text-center mb-6">
										<div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
											<span className="text-3xl">😴</span>
										</div>
										<h3 className="text-2xl font-bold text-red-800 mb-4">
											Traditional Learning
										</h3>
									</div>
									<ul className="space-y-3 text-gray-700">
										<li className="flex items-start gap-3">
											<span className="text-red-500 mt-1">❌</span>
											<span>One-size-fits-all content</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-red-500 mt-1">❌</span>
											<span>Wastes time on what you know</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-red-500 mt-1">❌</span>
											<span>Ignores your learning style</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-red-500 mt-1">❌</span>
											<span>Static, outdated materials</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-red-500 mt-1">❌</span>
											<span>No real-time adaptation</span>
										</li>
									</ul>
								</div>
							</div>

							{/* AI Learning */}
							<div
								className="bg-sky-50 p-8 rounded-3xl border-2 border-sky-200"
								style={stripedBorderStyle("sky")}
							>
								<div className="bg-sky-50 p-6 rounded-2xl">
									<div className="text-center mb-6">
										<div className="w-16 h-16 bg-sky-100 rounded-full flex items-center justify-center mx-auto mb-4">
											<span className="text-3xl">🚀</span>
										</div>
										<h3 className="text-2xl font-bold text-sky-800 mb-4">
											AI-Powered Learning
										</h3>
									</div>
									<ul className="space-y-3 text-gray-700">
										<li className="flex items-start gap-3">
											<span className="text-sky-500 mt-1">✅</span>
											<span>Completely personalized to you</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-sky-500 mt-1">✅</span>
											<span>Skips what you already know</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-sky-500 mt-1">✅</span>
											<span>Adapts to your learning patterns</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-sky-500 mt-1">✅</span>
											<span>Content generated in real-time</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-sky-500 mt-1">✅</span>
											<span>Continuously evolves with you</span>
										</li>
									</ul>
								</div>
							</div>
						</div>
					</div>
				</section>

				{/* How AI Makes Learning Magical */}
				<section className="py-16 px-4">
					<div className="max-w-5xl mx-auto">
						<h2 className="text-3xl md:text-4xl font-bold text-center mb-12 text-gray-900">
							How AI Makes Learning Magical
						</h2>

						<div className="grid md:grid-cols-3 gap-8 mb-12">
							<div
								className="bg-white p-8 rounded-3xl shadow-lg border-2 border-blue-200"
								style={stripedBorderStyle("sky")}
							>
								<div className="bg-white p-6 rounded-2xl h-full">
									<div className="bg-blue-100 w-16 h-16 rounded-full flex items-center justify-center mb-6 mx-auto">
										<svg
											className="w-8 h-8 text-blue-600"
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
									<h3 className="text-xl font-bold mb-4 text-center">
										🧠 Reads Your Mind
									</h3>
									<p className="text-gray-700 text-center">
										AI analyzes your responses to understand exactly what you
										know and what you don't. It's like having a tutor who can
										see inside your brain.
									</p>
								</div>
							</div>

							<div
								className="bg-white p-8 rounded-3xl shadow-lg border-2 border-emerald-200"
								style={stripedBorderStyle("sage")}
							>
								<div className="bg-white p-6 rounded-2xl h-full">
									<div className="bg-emerald-100 w-16 h-16 rounded-full flex items-center justify-center mb-6 mx-auto">
										<svg
											className="w-8 h-8 text-emerald-600"
											viewBox="0 0 24 24"
											fill="none"
										>
											<path
												d="M13 2L3 14H12L11 22L21 10H12L13 2Z"
												stroke="currentColor"
												strokeWidth="2"
												strokeLinecap="round"
												strokeLinejoin="round"
											/>
										</svg>
									</div>
									<h3 className="text-xl font-bold mb-4 text-center">
										⚡ Instant Adaptation
									</h3>
									<p className="text-gray-700 text-center">
										Every answer you give reshapes your learning path in
										real-time. The AI creates new content, questions, and
										explanations just for you.
									</p>
								</div>
							</div>

							<div
								className="bg-white p-8 rounded-3xl shadow-lg border-2 border-golden"
								style={stripedBorderStyle("golden")}
							>
								<div className="bg-white p-6 rounded-2xl h-full">
									<div className="bg-yellow-100 w-16 h-16 rounded-full flex items-center justify-center mb-6 mx-auto">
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
									<h3 className="text-xl font-bold mb-4 text-center">
										🎯 Perfect Precision
									</h3>
									<p className="text-gray-700 text-center">
										No more studying irrelevant material. AI identifies your
										exact knowledge gaps and creates laser-focused content to
										fill them.
									</p>
								</div>
							</div>
						</div>
					</div>
				</section>

				{/* The AI Learning Experience */}
				<section className="py-16 px-4">
					<div className="max-w-5xl mx-auto">
						<h2 className="text-3xl md:text-4xl font-bold text-center mb-12 text-gray-900">
							Your AI Learning Journey
						</h2>

						<div className="grid md:grid-cols-2 gap-8 mb-12">
							<div
								className="bg-white p-8 rounded-3xl shadow-lg border-2 border-indigo-200"
								style={stripedBorderStyle("sky")}
							>
								<div className="bg-white p-6 rounded-2xl h-full">
									<div className="flex items-center mb-6">
										<div className="bg-indigo-500 text-white w-12 h-12 rounded-full flex items-center justify-center font-bold text-xl mr-4">
											1
										</div>
										<h3 className="text-2xl font-bold text-gray-900">
											AI Assessment
										</h3>
									</div>
									<p className="text-gray-700 mb-4">
										Tell the AI what you know about a topic. It instantly maps
										your knowledge and identifies exactly what you need to
										learn.
									</p>
									<div className="bg-indigo-50 p-4 rounded-lg">
										<p className="text-indigo-800 font-semibold text-sm">
											🤖 "I can see you understand the basics but need help with
											advanced concepts. Let me create a perfect lesson for
											you."
										</p>
									</div>
								</div>
							</div>

							<div
								className="bg-white p-8 rounded-3xl shadow-lg border-2 border-emerald-200"
								style={stripedBorderStyle("sage")}
							>
								<div className="bg-white p-6 rounded-2xl h-full">
									<div className="flex items-center mb-6">
										<div className="bg-emerald-500 text-white w-12 h-12 rounded-full flex items-center justify-center font-bold text-xl mr-4">
											2
										</div>
										<h3 className="text-2xl font-bold text-gray-900">
											Dynamic Content Creation
										</h3>
									</div>
									<p className="text-gray-700 mb-4">
										Watch as AI generates personalized lessons, questions, and
										explanations in real-time, tailored specifically to your
										knowledge gaps.
									</p>
									<div className="bg-emerald-50 p-4 rounded-lg">
										<p className="text-emerald-800 font-semibold text-sm">
											⚡ Content appears instantly, perfectly matched to your
											learning needs
										</p>
									</div>
								</div>
							</div>

							<div
								className="bg-white p-8 rounded-3xl shadow-lg border-2 border-sky-200"
								style={stripedBorderStyle("sky")}
							>
								<div className="bg-white p-6 rounded-2xl h-full">
									<div className="flex items-center mb-6">
										<div className="bg-sky-500 text-white w-12 h-12 rounded-full flex items-center justify-center font-bold text-xl mr-4">
											3
										</div>
										<h3 className="text-2xl font-bold text-gray-900">
											Intelligent Feedback
										</h3>
									</div>
									<p className="text-gray-700 mb-4">
										Receive instant, personalized feedback that doesn't just
										tell you if you're right or wrong, but explains why and how
										to improve.
									</p>
									<div className="bg-sky-50 p-4 rounded-lg">
										<p className="text-sky-800 font-semibold text-sm">
											🎯 Every response shapes your next learning experience
										</p>
									</div>
								</div>
							</div>

							<div
								className="bg-white p-8 rounded-3xl shadow-lg border-2 border-orange-200"
								style={stripedBorderStyle("golden")}
							>
								<div className="bg-white p-6 rounded-2xl h-full">
									<div className="flex items-center mb-6">
										<div className="bg-orange-500 text-white w-12 h-12 rounded-full flex items-center justify-center font-bold text-xl mr-4">
											4
										</div>
										<h3 className="text-2xl font-bold text-gray-900">
											Continuous Evolution
										</h3>
									</div>
									<p className="text-gray-700 mb-4">
										Your AI tutor never stops learning about you. It creates
										flashcards for your weak spots and adjusts difficulty in
										real-time.
									</p>
									<div className="bg-orange-50 p-4 rounded-lg">
										<p className="text-orange-800 font-semibold text-sm">
											🚀 The more you learn, the smarter your AI becomes
										</p>
									</div>
								</div>
							</div>
						</div>
					</div>
				</section>

				{/* Success Stories */}
				<section className="py-16 px-4">
					<div className="max-w-5xl mx-auto">
						<h2 className="text-3xl font-bold text-center mb-12 text-gray-900">
							Learners Are Amazed by AI-Powered Results
						</h2>

						<div className="grid md:grid-cols-3 gap-8 mb-12">
							<div className="bg-white p-6 rounded-3xl shadow-lg border-2 border-blue-200">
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
									"It's like having a personal tutor who knows exactly what I
									struggle with. The AI created content I've never seen anywhere
									else, perfectly matched to my gaps."
								</p>
								<div className="font-semibold">Alex M.</div>
								<div className="text-blue-600 text-sm">
									Certified in 3 weeks instead of 3 months
								</div>
							</div>

							<div className="bg-white p-6 rounded-3xl shadow-lg border-2 border-emerald-200">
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
									"I was skeptical about AI learning, but this is incredible. It
									actually understands how I think and creates explanations that
									click for me instantly."
								</p>
								<div className="font-semibold">Maria L.</div>
								<div className="text-emerald-600 text-sm">
									Scored 95% on first attempt
								</div>
							</div>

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
									"The AI flashcards it generated from my wrong answers were
									pure gold. It knew exactly what I needed to review. This is
									the future of education."
								</p>
								<div className="font-semibold">David K.</div>
								<div className="text-sky-600 text-sm">
									Reduced study time by 70%
								</div>
							</div>
						</div>
					</div>
				</section>

				{/* Final CTA */}
				<section className="py-16 px-4">
					<div className="max-w-4xl mx-auto">
						<div
							className="bg-gradient-to-r from-sky-50 to-blue-50 p-8 rounded-3xl border-2 border-sky-200 text-center"
							style={stripedBorderStyle("sky")}
						>
							<div className="bg-white p-8 rounded-2xl">
								<h2 className="text-3xl md:text-4xl font-bold mb-6 text-gray-900">
									Ready to Experience AI-Powered Learning?
								</h2>
								<p className="text-xl mb-8 text-gray-700 leading-relaxed">
									Stop learning the old way. Discover the transformative power
									of AI that truly understands how you learn.
								</p>

								<div className="mb-8">
									<Link
										to="/certifications"
										className="group relative px-8 md:px-10 py-3 md:py-4 text-white rounded-full font-semibold text-lg md:text-xl flex items-center gap-3 bg-sky-dark hover:bg-sky transition-all duration-300 hover:scale-105 shadow-lg mx-auto w-fit"
									>
										<span className="relative z-10">🚀 Unlock My AI Tutor</span>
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

								<div className="grid md:grid-cols-3 gap-6 text-sm text-gray-600">
									<div className="flex items-center justify-center gap-2">
										<span className="text-sky-500">✓</span>
										<span>Personalized to your brain</span>
									</div>
									<div className="flex items-center justify-center gap-2">
										<span className="text-sky-500">✓</span>
										<span>Content created in real-time</span>
									</div>
									<div className="flex items-center justify-center gap-2">
										<span className="text-sky-500">✓</span>
										<span>10x faster than traditional learning</span>
									</div>
								</div>

								<p className="text-sm text-gray-500 mt-6">
									Available now • Experience the future of personalized learning
								</p>
							</div>
						</div>
					</div>
				</section>
			</div>
		</Layout>
	);
}
