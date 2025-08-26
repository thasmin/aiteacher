import { createFileRoute, Link } from "@tanstack/react-router";
import Layout from "../components/Layout";
import Logo from "../components/Logo";
import { stripedBorderStyle } from "../lib/clientUtils";

export const Route = createFileRoute("/intro")({
	component: IntroPage,
	loader: async ({ context: { session } }) => {
		return { session };
	},
});

function IntroPage() {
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

				{/* Hero Section - Career Change Focus */}
				<section className="text-center pt-4 pb-8 px-4">
					<div className="mb-8">
						<div className="inline-flex items-center gap-3 px-6 py-3 bg-emerald-50 border-2 border-emerald-200 rounded-full mb-6">
							<div className="w-3 h-3 bg-emerald-500 rounded-full animate-pulse" />
							<span className="text-lg font-bold text-emerald-800">
								🌟 New to AWS? Start Learning Now
							</span>
						</div>
					</div>

					<Logo className="w-[80px] h-[80px] mx-auto mb-6" />

					<h1 className="text-5xl md:text-6xl font-bold mb-6 bg-gradient-to-r from-emerald-600 to-emerald-800 bg-clip-text text-transparent">
						Launch Your Cloud Career
					</h1>

					<h2 className="text-2xl md:text-3xl font-semibold mb-6 text-gray-800">
						From Zero to AWS Certified Professional
					</h2>

					<p className="text-xl md:text-2xl mb-8 max-w-4xl mx-auto text-gray-700 leading-relaxed">
						Ready for a career change? AWS certification opens doors to
						<span className="font-bold text-emerald-700">
							{" "}
							high-paying tech jobs{" "}
						</span>
						in the fastest-growing industry. No prior cloud experience required.
					</p>

					<div className="mb-8">
						<Link
							to="/certifications"
							className="group relative px-8 md:px-10 py-3 md:py-4 text-white rounded-full font-semibold text-lg md:text-xl flex items-center gap-3 bg-emerald-600 hover:bg-emerald-500 transition-all duration-300 hover:scale-105 shadow-lg mx-auto w-fit"
						>
							<span className="relative z-10">🚀 Begin My Career Change</span>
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
							Start your career transformation today
						</p>
					</div>

					{/* Key Stats */}
					<div className="flex justify-center items-center gap-8 text-sm text-gray-600 flex-wrap">
						<div className="flex items-center gap-2">
							<span className="text-2xl">💼</span>
							<span>
								<strong>Entry-level</strong> friendly
							</span>
						</div>
						<div className="flex items-center gap-2">
							<span className="text-2xl">📈</span>
							<span>
								<strong>$75k+</strong> starting salary
							</span>
						</div>
						<div className="flex items-center gap-2">
							<span className="text-2xl">⏱️</span>
							<span>
								<strong>3-6 months</strong> to certified
							</span>
						</div>
					</div>
				</section>

				{/* Why AWS Section */}
				<section className="py-16 px-4">
					<div className="max-w-5xl mx-auto">
						<div className="text-center mb-12">
							<h2 className="text-3xl md:text-4xl font-bold mb-6 text-gray-900">
								Why AWS is Your Gateway to Tech
							</h2>
							<p className="text-xl text-gray-700 leading-relaxed max-w-3xl mx-auto">
								Amazon Web Services powers 33% of the internet. Companies are
								desperately seeking AWS-certified professionals, making it the
								perfect entry point for career changers.
							</p>
						</div>

						<div className="grid md:grid-cols-3 gap-8 mb-12">
							<div className="text-center">
								<div className="text-6xl mb-4">🌍</div>
								<h3 className="text-2xl font-bold mb-3 text-gray-900">
									Massive Demand
								</h3>
								<p className="text-gray-600">
									Over <strong>500,000 open AWS jobs</strong> worldwide with
									demand growing 35% year-over-year
								</p>
							</div>

							<div className="text-center">
								<div className="text-6xl mb-4">💰</div>
								<h3 className="text-2xl font-bold mb-3 text-gray-900">
									Great Starting Pay
								</h3>
								<p className="text-gray-600">
									Entry-level AWS roles start at{" "}
									<strong>$75,000-$95,000</strong> with rapid advancement
									potential
								</p>
							</div>

							<div className="text-center">
								<div className="text-6xl mb-4">🎯</div>
								<h3 className="text-2xl font-bold mb-3 text-gray-900">
									Skills Transfer
								</h3>
								<p className="text-gray-600">
									Your existing experience in <strong>any field</strong> gives
									you unique advantages in cloud consulting
								</p>
							</div>
						</div>
					</div>
				</section>

				{/* Career Path Section */}
				<section className="py-16 px-4">
					<div className="max-w-5xl mx-auto">
						<h2 className="text-3xl md:text-4xl font-bold text-center mb-12 text-gray-900">
							Your AWS Career Journey
						</h2>

						<div className="grid md:grid-cols-2 gap-8 mb-12">
							{/* Step 1 */}
							<div
								className="bg-white p-8 rounded-3xl shadow-lg border-2 border-emerald-200"
								style={stripedBorderStyle("sage")}
							>
								<div className="bg-white p-6 rounded-2xl">
									<div className="flex items-center mb-6">
										<div className="bg-emerald-500 text-white w-12 h-12 rounded-full flex items-center justify-center font-bold text-xl mr-4">
											1
										</div>
										<h3 className="text-2xl font-bold text-gray-900">
											Start with Cloud Practitioner
										</h3>
									</div>
									<p className="text-gray-700 mb-4">
										The foundational AWS certification perfect for beginners. No
										technical background required.
									</p>
									<div className="bg-emerald-50 p-4 rounded-lg">
										<p className="text-emerald-800 font-semibold">
											💼 Entry Roles: $75k - $95k
										</p>
										<p className="text-sm text-emerald-700 mt-1">
											Cloud Support, Sales Engineer, Technical Account Manager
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
										<div className="bg-blue-500 text-white w-12 h-12 rounded-full flex items-center justify-center font-bold text-xl mr-4">
											2
										</div>
										<h3 className="text-2xl font-bold text-gray-900">
											Advance to Associate Level
										</h3>
									</div>
									<p className="text-gray-700 mb-4">
										Solutions Architect or Developer Associate opens doors to
										hands-on technical roles.
									</p>
									<div className="bg-blue-50 p-4 rounded-lg">
										<p className="text-blue-800 font-semibold">
											💼 Mid-Level Roles: $95k - $130k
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
										<div className="bg-purple-500 text-white w-12 h-12 rounded-full flex items-center justify-center font-bold text-xl mr-4">
											3
										</div>
										<h3 className="text-2xl font-bold text-gray-900">
											Reach Professional Level
										</h3>
									</div>
									<p className="text-gray-700 mb-4">
										Professional certifications position you for senior
										leadership and specialized roles.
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
										<div className="bg-yellow-500 text-white w-12 h-12 rounded-full flex items-center justify-center font-bold text-xl mr-4">
											4
										</div>
										<h3 className="text-2xl font-bold text-gray-900">
											Become an Expert
										</h3>
									</div>
									<p className="text-gray-700 mb-4">
										Specialty certifications in Security, Machine Learning, or
										Networking make you irreplaceable.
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
								to="/certifications"
								className="group relative px-8 md:px-10 py-3 md:py-4 text-white rounded-full font-semibold text-lg md:text-xl flex items-center gap-3 bg-emerald-600 hover:bg-emerald-500 transition-all duration-300 hover:scale-105 shadow-lg mx-auto w-fit"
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
						</div>
					</div>
				</section>

				{/* How We Help Section */}
				<section className="py-16 px-4">
					<div className="max-w-5xl mx-auto">
						<div className="text-center mb-12">
							<h2 className="text-3xl md:text-4xl font-bold mb-6 text-gray-900">
								How We Accelerate Your Success
							</h2>
							<p className="text-xl text-gray-700 leading-relaxed">
								Traditional study methods waste your time. We leverage your
								existing knowledge to fast-track your certification.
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
											<span>Start from absolute zero</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-red-500 mt-1">❌</span>
											<span>Study 150+ hours of generic content</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-red-500 mt-1">❌</span>
											<span>Ignore your existing skills</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-red-500 mt-1">❌</span>
											<span>High dropout rates for career changers</span>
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
											<span>Build on your existing knowledge</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-emerald-500 mt-1">✅</span>
											<span>Focus only on what you need to learn</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-emerald-500 mt-1">✅</span>
											<span>Connect cloud concepts to your experience</span>
										</li>
										<li className="flex items-start gap-3">
											<span className="text-emerald-500 mt-1">✅</span>
											<span>Career-changer success stories</span>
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
							Real Career Changers, Real Results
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
									"From restaurant manager to Cloud Engineer in 8 months. My
									management experience actually helped me understand business
									requirements better than most technical people."
								</p>
								<div className="font-semibold">
									Jessica M. - Former Restaurant Manager
								</div>
								<div className="text-emerald-600 text-sm">
									Now earning $85k at a tech startup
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
									"Teaching background gave me a huge advantage in technical
									training roles. Got my first AWS job before I even finished my
									second certification."
								</p>
								<div className="font-semibold">
									David R. - Former High School Teacher
								</div>
								<div className="text-blue-600 text-sm">
									Now Technical Trainer at $92k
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
									"My sales experience translated perfectly to cloud consulting.
									Clients trust me because I understand their business
									challenges, not just the technology."
								</p>
								<div className="font-semibold">Maria L. - Former Sales Rep</div>
								<div className="text-purple-600 text-sm">
									Now Solutions Architect at $115k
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
								Your Background is Your Superpower
							</h2>
							<p className="text-xl text-gray-700 leading-relaxed">
								Companies don't just need technical skills—they need people who
								understand business, customers, and real-world problems.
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
										Perfect for cloud consulting, solution architecture, and
										technical account management.
									</p>
									<div className="bg-blue-50 p-4 rounded-lg">
										<p className="text-blue-800 font-semibold">
											Your advantage:
										</p>
										<p className="text-sm text-blue-700">
											You understand ROI, budgets, and business requirements
											that pure techies often miss.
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
										Ideal for technical support, customer success, and
										client-facing engineering roles.
									</p>
									<div className="bg-emerald-50 p-4 rounded-lg">
										<p className="text-emerald-800 font-semibold">
											Your advantage:
										</p>
										<p className="text-sm text-emerald-700">
											You can explain complex technical concepts in simple terms
											that customers understand.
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
										Perfect for technical training, documentation, and developer
										relations.
									</p>
									<div className="bg-purple-50 p-4 rounded-lg">
										<p className="text-purple-800 font-semibold">
											Your advantage:
										</p>
										<p className="text-sm text-purple-700">
											You know how to break down complex topics and help others
											learn effectively.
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
										Natural fit for DevOps, infrastructure management, and
										reliability engineering.
									</p>
									<div className="bg-orange-50 p-4 rounded-lg">
										<p className="text-orange-800 font-semibold">
											Your advantage:
										</p>
										<p className="text-sm text-orange-700">
											You understand processes, efficiency, and keeping systems
											running smoothly.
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
									Ready to Change Your Life?
								</h2>
								<p className="text-xl mb-8 text-gray-700 leading-relaxed">
									People just like you can successfully transition to
									high-paying cloud careers. Your journey starts with a single
									step.
								</p>

								<div className="mb-8">
									<Link
										to="/certifications"
										className="group relative px-8 md:px-10 py-3 md:py-4 text-white rounded-full font-semibold text-lg md:text-xl flex items-center gap-3 bg-emerald-600 hover:bg-emerald-500 transition-all duration-300 hover:scale-105 shadow-lg mx-auto w-fit"
									>
										<span className="relative z-10">
											🚀 Start My Career Change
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
										<span>No experience required</span>
									</div>
									<div className="flex items-center justify-center gap-2">
										<span className="text-emerald-500">✓</span>
										<span>Personalized learning path</span>
									</div>
									<div className="flex items-center justify-center gap-2">
										<span className="text-emerald-500">✓</span>
										<span>Career change support</span>
									</div>
								</div>

								<p className="text-sm text-gray-500 mt-6">
									Available now • Start your AWS certification journey today
								</p>
							</div>
						</div>
					</div>
				</section>
			</div>
		</Layout>
	);
}
