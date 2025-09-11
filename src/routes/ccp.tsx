import { createFileRoute, Link } from "@tanstack/react-router";
import Layout from "../components/Layout";
import Logo from "../components/Logo";
import PricingBanner from "../components/PricingBanner";
import { stripedBorderStyle } from "../lib/clientUtils";

export const Route = createFileRoute("/ccp")({
	component: CCPPage,
	loader: async ({ context: { session } }) => {
		return { session };
	},
});

function CCPPage() {
	return (
		<Layout hideFeedback>
			<div className="max-w-6xl mx-auto">
				<PricingBanner
					ctaText="Check out the syllabus"
					ctaHref="/certification/aws-certified-cloud-practitioner"
				/>
				{/* Hero Section - CCP Focus */}
				<section className="text-center pt-4 pb-8 px-4">
					<div className="mb-8">
						<div className="inline-flex items-center gap-3 px-6 py-3 bg-emerald-50 border-2 border-emerald-200 rounded-full mb-6">
							<div className="w-3 h-3 bg-emerald-500 rounded-full animate-pulse" />
							<span className="text-lg font-bold text-emerald-800">
								🌟 Master AWS Cloud Practitioner
							</span>
						</div>
					</div>

					<Logo className="w-[80px] h-[80px] mx-auto mb-6" />

					<h1 className="text-5xl md:text-6xl font-bold mb-6 bg-gradient-to-r from-emerald-600 to-emerald-800 bg-clip-text text-transparent">
						AWS Certified Cloud Practitioner
					</h1>

					<h2 className="text-2xl md:text-3xl font-semibold mb-6 text-gray-800">
						Your Gateway to AWS Certification
					</h2>

					<p className="text-xl md:text-2xl mb-8 max-w-4xl mx-auto text-gray-700 leading-relaxed">
						The AWS Certified Cloud Practitioner is your first step into the
						cloud.
						<span className="font-bold text-emerald-700">
							{" "}
							Perfect for beginners{" "}
						</span>
						with no prior cloud experience required.
					</p>

					<div className="mb-8">
						<Link
							to="/certification/$slug"
							params={{ slug: "aws-certified-cloud-practitioner" }}
							className="group relative px-8 md:px-10 py-3 md:py-4 text-white rounded-full font-semibold text-lg md:text-xl flex items-center gap-3 bg-emerald-600 hover:bg-emerald-500 transition-all duration-300 hover:scale-105 shadow-lg mx-auto w-fit"
						>
							<span className="relative z-10">🚀 Start Your CCP Journey</span>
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
							Begin your AWS certification path
						</p>
					</div>

					{/* Key Stats */}
					<div className="flex justify-center items-center gap-8 text-sm text-gray-600 flex-wrap">
						<div className="flex items-center gap-2">
							<span className="text-2xl">📚</span>
							<span>
								<strong>Foundational</strong> certification
							</span>
						</div>
						<div className="flex items-center gap-2">
							<span className="text-2xl">⏱️</span>
							<span>
								<strong>2-3 months</strong> to certified
							</span>
						</div>
						<div className="flex items-center gap-2">
							<span className="text-2xl">🎯</span>
							<span>
								<strong>Entry-level</strong> AWS roles
							</span>
						</div>
					</div>
				</section>

				{/* Why AWS CCP Section */}
				<section className="py-16 px-4">
					<div className="max-w-5xl mx-auto">
						<div className="text-center mb-12">
							<h2 className="text-3xl md:text-4xl font-bold mb-6 text-gray-900">
								Why Start with AWS Cloud Practitioner?
							</h2>
							<p className="text-xl text-gray-700 leading-relaxed max-w-3xl mx-auto">
								The AWS Certified Cloud Practitioner is the perfect entry point
								for anyone new to cloud computing. It validates your
								understanding of AWS Cloud concepts, services, and terminology.
							</p>
						</div>

						<div className="grid md:grid-cols-3 gap-8 mb-12">
							<div className="text-center">
								<div className="text-6xl mb-4">🚀</div>
								<h3 className="text-2xl font-bold mb-3 text-gray-900">
									Quick to Achieve
								</h3>
								<p className="text-gray-600">
									Complete your certification in <strong>2-3 months</strong>{" "}
									with dedicated study, opening doors to AWS roles immediately
								</p>
							</div>

							<div className="text-center">
								<div className="text-6xl mb-4">💰</div>
								<h3 className="text-2xl font-bold mb-3 text-gray-900">
									High ROI
								</h3>
								<p className="text-gray-600">
									Entry-level AWS roles start at{" "}
									<strong>$70,000-$90,000</strong> with rapid advancement
									potential in the growing cloud market
								</p>
							</div>

							<div className="text-center">
								<div className="text-6xl mb-4">🏆</div>
								<h3 className="text-2xl font-bold mb-3 text-gray-900">
									Industry Recognition
								</h3>
								<p className="text-gray-600">
									Recognized globally as proof of your AWS Cloud knowledge,
									making you stand out to employers worldwide
								</p>
							</div>
						</div>
					</div>
				</section>

				{/* Career Path Section */}
				<section className="py-16 px-4">
					<div className="max-w-5xl mx-auto">
						<h2 className="text-3xl md:text-4xl font-bold text-center mb-12 text-gray-900">
							Your AWS Career Path Starts Here
						</h2>

						<div className="grid md:grid-cols-2 gap-8 mb-12">
							{/* Step 1 */}
							<div
								className="bg-white p-8 rounded-3xl shadow-lg border-2 border-emerald-200"
								style={stripedBorderStyle("sage")}
							>
								<div className="bg-white p-6 rounded-2xl">
									<div className="flex items-center mb-6">
										<div className="bg-emerald-500 text-white w-8 h-8 md:w-12 md:h-12 shrink-0 rounded-full flex items-center justify-center font-bold text-xl mr-2 md:mr-4">
											1
										</div>
										<h3 className="text-2xl font-bold text-gray-900">
											Earn Your Cloud Practitioner
										</h3>
									</div>
									<p className="text-gray-700 mb-4">
										Master the fundamentals of AWS Cloud concepts, services, and
										best practices. Perfect for building your cloud foundation.
									</p>
									<div className="bg-emerald-50 p-4 rounded-lg">
										<p className="text-emerald-800 font-semibold">
											💼 Entry Roles: $70k - $90k
										</p>
										<p className="text-sm text-emerald-700 mt-1">
											Cloud Support Associate, Junior Cloud Engineer, AWS Sales
											Specialist
										</p>
									</div>
								</div>
							</div>

							{/* Step 2 */}
							<div
								className="bg-white p-8 rounded-3xl shadow-lg border-2 border-blue-200"
								style={stripedBorderStyle("sky")}
							>
								<div className="bg-white p-6 rounded-2xl">
									<div className="flex items-center mb-6">
										<div className="bg-blue-500 text-white w-8 h-8 md:w-12 md:h-12 shrink-0 rounded-full flex items-center justify-center font-bold text-xl mr-2 md:mr-4">
											2
										</div>
										<h3 className="text-2xl font-bold text-gray-900">
											Advance to Associate Level
										</h3>
									</div>
									<p className="text-gray-700 mb-4">
										Build on your foundation with Solutions Architect or
										Developer Associate certifications for hands-on technical
										roles.
									</p>
									<div className="bg-blue-50 p-4 rounded-lg">
										<p className="text-blue-800 font-semibold">
											💼 Mid-Level Roles: $90k - $130k
										</p>
										<p className="text-sm text-blue-700 mt-1">
											Cloud Engineer, Solutions Architect, DevOps Engineer
										</p>
									</div>
								</div>
							</div>

							{/* Step 3 */}
							<div
								className="bg-white p-8 rounded-3xl shadow-lg border-2 border-purple-200"
								style={stripedBorderStyle("coral")}
							>
								<div className="bg-white p-6 rounded-2xl">
									<div className="flex items-center mb-6">
										<div className="bg-purple-500 text-white w-8 h-8 md:w-12 md:h-12 shrink-0 rounded-full flex items-center justify-center font-bold text-xl mr-2 md:mr-4">
											3
										</div>
										<h3 className="text-2xl font-bold text-gray-900">
											Reach Professional Level
										</h3>
									</div>
									<p className="text-gray-700 mb-4">
										Professional certifications position you for senior
										leadership and specialized roles in cloud architecture.
									</p>
									<div className="bg-purple-50 p-4 rounded-lg">
										<p className="text-purple-800 font-semibold">
											💼 Senior Roles: $130k - $200k+
										</p>
										<p className="text-sm text-purple-700 mt-1">
											Principal Architect, Cloud Consultant, Technical Director
										</p>
									</div>
								</div>
							</div>

							{/* Step 4 */}
							<div
								className="bg-white p-8 rounded-3xl shadow-lg border-2 border-golden"
								style={stripedBorderStyle("golden")}
							>
								<div className="bg-white p-6 rounded-2xl">
									<div className="flex items-center mb-6">
										<div className="bg-yellow-500 text-white w-8 h-8 md:w-12 md:h-12 shrink-0 rounded-full flex items-center justify-center font-bold text-xl mr-2 md:mr-4">
											4
										</div>
										<h3 className="text-2xl font-bold text-gray-900">
											Become an AWS Expert
										</h3>
									</div>
									<p className="text-gray-700 mb-4">
										Specialty certifications in Security, Machine Learning, or
										Networking make you an indispensable AWS expert.
									</p>
									<div className="bg-yellow-50 p-4 rounded-lg">
										<p className="text-yellow-800 font-semibold">
											💼 Expert Roles: $200k+
										</p>
										<p className="text-sm text-yellow-700 mt-1">
											Chief Cloud Officer, Independent Consultant, Startup CTO
										</p>
									</div>
								</div>
							</div>
						</div>

						<div className="text-center">
							<Link
								to="/certification/$slug"
								params={{ slug: "aws-certified-cloud-practitioner" }}
								className="group relative px-8 md:px-10 py-3 md:py-4 text-white rounded-full font-semibold text-lg md:text-xl flex items-center gap-3 bg-emerald-600 hover:bg-emerald-500 transition-all duration-300 hover:scale-105 shadow-lg mx-auto w-fit"
							>
								<span className="relative z-10">Start Your CCP Journey</span>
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

				{/* How We Help Section */}
				<section className="py-16 px-4">
					<div className="max-w-5xl mx-auto">
						<div className="text-center mb-12">
							<h2 className="text-3xl md:text-4xl font-bold mb-6 text-gray-900">
								How We Accelerate Your CCP Success
							</h2>
							<p className="text-xl text-gray-700 leading-relaxed">
								Traditional study methods waste your time. We leverage AI to
								create personalized learning paths specifically for the Cloud
								Practitioner exam.
							</p>
						</div>

						<div className="grid md:grid-cols-2 gap-8 mb-12">
							{/* Traditional Way */}
							<div
								className="bg-red-50 p-8 rounded-3xl border-2 border-red-200"
								style={stripedBorderStyle("coral")}
							>
								<div className="bg-red-50 p-6 rounded-2xl">
									<div className="text-center mb-6">
										<div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
											<span className="text-3xl">😰</span>
										</div>
										<h3 className="text-2xl font-bold text-red-800 mb-4">
											Traditional Learning
										</h3>
									</div>
									<ul className="space-y-3 text-gray-700">
										<li className="flex items-start gap-3">
											<span className="text-red-500 mt-1">❌</span>
											<span>
												Generic study guides that don't fit your background
											</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-red-500 mt-1">❌</span>
											<span>Study 200+ pages of AWS documentation</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-red-500 mt-1">❌</span>
											<span>
												Practice tests that don't explain why answers are wrong
											</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-red-500 mt-1">❌</span>
											<span>High failure rates on first attempt</span>
										</li>
									</ul>
								</div>
							</div>

							{/* Our Way */}
							<div
								className="bg-emerald-50 p-8 rounded-3xl border-2 border-emerald-200"
								style={stripedBorderStyle("sage")}
							>
								<div className="bg-emerald-50 p-6 rounded-2xl">
									<div className="text-center mb-6">
										<div className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-4">
											<span className="text-3xl">🎯</span>
										</div>
										<h3 className="text-2xl font-bold text-emerald-800 mb-4">
											Our Smart Approach
										</h3>
									</div>
									<ul className="space-y-3 text-gray-700">
										<li className="flex items-start gap-3">
											<span className="text-emerald-500 mt-1">✅</span>
											<span>
												AI-generated content tailored to your knowledge level
											</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-emerald-500 mt-1">✅</span>
											<span>
												Focus only on CCP exam topics you need to learn
											</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-emerald-500 mt-1">✅</span>
											<span>
												Real-time feedback explaining correct and incorrect
												answers
											</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-emerald-500 mt-1">✅</span>
											<span>
												Proven success stories with first-attempt passes
											</span>
										</li>
									</ul>
								</div>
							</div>
						</div>
					</div>
				</section>

				{/* Success Stories */}
				<section className="py-16 px-4">
					<div className="max-w-5xl mx-auto">
						<h2 className="text-3xl font-bold text-center mb-12 text-gray-900">
							Real CCP Success Stories
						</h2>

						<div className="grid md:grid-cols-3 gap-8 mb-12">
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
									"From marketing to cloud engineer in 3 months. The
									personalized lessons made complex AWS concepts easy to
									understand."
								</p>
								<div className="font-semibold">
									Sarah K. - Former Marketing Manager
								</div>
								<div className="text-emerald-600 text-sm">
									Passed CCP on first attempt
								</div>
							</div>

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
									"Zero tech background, but the AI explanations broke
									everything down step-by-step. Got my CCP certification and a
									new job!"
								</p>
								<div className="font-semibold">
									Mike R. - Former Retail Manager
								</div>
								<div className="text-blue-600 text-sm">
									Now Cloud Support Engineer at $78k
								</div>
							</div>

							<div className="bg-white p-6 rounded-3xl shadow-lg border-2 border-purple-200">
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
									"The real-time feedback was game-changing. I finally
									understood why I was getting questions wrong and how to fix
									it."
								</p>
								<div className="font-semibold">
									Lisa T. - Former Administrative Assistant
								</div>
								<div className="text-purple-600 text-sm">
									Passed CCP and promoted to Cloud Coordinator
								</div>
							</div>
						</div>
					</div>
				</section>

				{/* Why Your Background Matters */}
				<section className="py-16 px-4">
					<div className="max-w-5xl mx-auto">
						<div className="text-center mb-12">
							<h2 className="text-3xl md:text-4xl font-bold mb-6 text-gray-900">
								Your Background is Your Advantage
							</h2>
							<p className="text-xl text-gray-700 leading-relaxed">
								The Cloud Practitioner exam rewards practical thinking over
								technical depth. Your real-world experience gives you an edge.
							</p>
						</div>

						<div className="grid md:grid-cols-2 gap-8 mb-12">
							<div
								className="bg-white p-8 rounded-3xl shadow-lg border-2 border-blue-200"
								style={stripedBorderStyle("sky")}
							>
								<div className="bg-white p-6 rounded-2xl">
									<h3 className="text-2xl font-bold mb-4 text-gray-900">
										🏢 Business Background?
									</h3>
									<p className="text-gray-700 mb-4">
										Perfect for understanding cloud economics, billing, and
										business value propositions.
									</p>
									<div className="bg-blue-50 p-4 rounded-lg">
										<p className="text-blue-800 font-semibold">
											Your advantage:
										</p>
										<p className="text-sm text-blue-700">
											You naturally understand ROI, cost optimization, and
											business cases for cloud adoption.
										</p>
									</div>
								</div>
							</div>

							<div
								className="bg-white p-8 rounded-3xl shadow-lg border-2 border-emerald-200"
								style={stripedBorderStyle("sage")}
							>
								<div className="bg-white p-6 rounded-2xl">
									<h3 className="text-2xl font-bold mb-4 text-gray-900">
										👥 Customer Service?
									</h3>
									<p className="text-gray-700 mb-4">
										Ideal for cloud support roles and understanding customer
										cloud migration needs.
									</p>
									<div className="bg-emerald-50 p-4 rounded-lg">
										<p className="text-emerald-800 font-semibold">
											Your advantage:
										</p>
										<p className="text-sm text-emerald-700">
											You excel at explaining technical concepts in simple terms
											and understanding user requirements.
										</p>
									</div>
								</div>
							</div>

							<div
								className="bg-white p-8 rounded-3xl shadow-lg border-2 border-purple-200"
								style={stripedBorderStyle("coral")}
							>
								<div className="bg-white p-6 rounded-2xl">
									<h3 className="text-2xl font-bold mb-4 text-gray-900">
										🎓 Education Background?
									</h3>
									<p className="text-gray-700 mb-4">
										Perfect for technical training and helping others learn
										cloud concepts.
									</p>
									<div className="bg-purple-50 p-4 rounded-lg">
										<p className="text-purple-800 font-semibold">
											Your advantage:
										</p>
										<p className="text-sm text-purple-700">
											You know how to structure learning and break down complex
											topics for better understanding.
										</p>
									</div>
								</div>
							</div>

							<div
								className="bg-white p-8 rounded-3xl shadow-lg border-2 border-orange-200"
								style={stripedBorderStyle("golden")}
							>
								<div className="bg-white p-6 rounded-2xl">
									<h3 className="text-2xl font-bold mb-4 text-gray-900">
										🔧 Operations Background?
									</h3>
									<p className="text-gray-700 mb-4">
										Natural fit for understanding cloud operations, monitoring,
										and service management.
									</p>
									<div className="bg-orange-50 p-4 rounded-lg">
										<p className="text-orange-800 font-semibold">
											Your advantage:
										</p>
										<p className="text-sm text-orange-700">
											You understand system reliability, uptime, and operational
											excellence in cloud environments.
										</p>
									</div>
								</div>
							</div>
						</div>
					</div>
				</section>

				{/* Final CTA */}
				<section className="py-16 px-4">
					<div className="max-w-4xl mx-auto">
						<div
							className="bg-gradient-to-r from-emerald-50 to-blue-50 p-8 rounded-3xl border-2 border-emerald-200 text-center"
							style={stripedBorderStyle("sage")}
						>
							<div className="bg-white p-8 rounded-2xl">
								<h2 className="text-3xl md:text-4xl font-bold mb-6 text-gray-900">
									Ready to Earn Your CCP?
								</h2>
								<p className="text-xl mb-8 text-gray-700 leading-relaxed">
									Join thousands who have successfully transitioned to cloud
									careers with the AWS Certified Cloud Practitioner
									certification.
								</p>

								<div className="mb-8">
									<Link
										to="/certification/$slug"
										params={{ slug: "aws-certified-cloud-practitioner" }}
										className="group relative px-8 md:px-10 py-3 md:py-4 text-white rounded-full font-semibold text-lg md:text-xl flex items-center gap-3 bg-emerald-600 hover:bg-emerald-500 transition-all duration-300 hover:scale-105 shadow-lg mx-auto w-fit"
									>
										<span className="relative z-10">
											🚀 Start Your CCP Certification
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

								<div className="grid md:grid-cols-3 gap-6 text-sm text-gray-600">
									<div className="flex items-center justify-center gap-2">
										<span className="text-emerald-500">✓</span>
										<span>AI-powered personalized learning</span>
									</div>
									<div className="flex items-center justify-center gap-2">
										<span className="text-emerald-500">✓</span>
										<span>Real-time feedback and explanations</span>
									</div>
									<div className="flex items-center justify-center gap-2">
										<span className="text-emerald-500">✓</span>
										<span>Practice exams and study guides</span>
									</div>
								</div>

								<p className="text-sm text-gray-500 mt-6">
									Start your AWS Cloud Practitioner journey today
								</p>
							</div>
						</div>
					</div>
				</section>
			</div>
		</Layout>
	);
}
