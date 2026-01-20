import { createFileRoute, Link } from "@tanstack/react-router";
import PageFooter from "../components/PageFooter";
import PageHeader from "../components/PageHeader";
import { useScrollTracking } from "../hooks/useScrollTracking";

const CERTIFICATIONS = {
	foundational: {
		label: "Foundational",
		color: "#22C55E",
		certs: [
			{
				name: "Cloud Practitioner",
				desc: "Cloud concepts, services, security, and pricing fundamentals",
			},
			{
				name: "AI Practitioner",
				desc: "AI/ML concepts, generative AI, and responsible AI practices",
			},
		],
	},
	associate: {
		label: "Associate",
		color: "#3B82F6",
		certs: [
			{
				name: "Solutions Architect",
				desc: "Design distributed systems and architectures on AWS",
			},
			{
				name: "Developer",
				desc: "Develop, deploy, and debug cloud-based applications",
			},
			{
				name: "SysOps Administrator",
				desc: "Deploy, manage, and operate workloads on AWS",
			},
			{
				name: "Data Engineer",
				desc: "Design and maintain data pipelines and storage",
			},
			{
				name: "Machine Learning Engineer",
				desc: "Build and deploy ML models in production",
			},
		],
	},
	professional: {
		label: "Professional",
		color: "#A855F7",
		certs: [
			{
				name: "Solutions Architect",
				desc: "Advanced architectural patterns for complex enterprise solutions",
			},
			{
				name: "DevOps Engineer",
				desc: "Continuous delivery systems and automation at scale",
			},
		],
	},
	specialty: {
		label: "Specialty",
		color: "#F97316",
		certs: [
			{
				name: "Advanced Networking",
				desc: "Complex networking tasks and AWS network architectures",
			},
			{
				name: "Machine Learning",
				desc: "Design, build, train, and deploy ML models on AWS",
			},
			{
				name: "Security",
				desc: "Secure workloads and architectures on AWS",
			},
		],
	},
} as const;

const ALL_CERTS_FLAT = Object.entries(CERTIFICATIONS).flatMap(([, level]) =>
	level.certs.map((cert) => ({
		...cert,
		level: level.label,
		color: level.color,
	})),
);

export const Route = createFileRoute("/")({
	component: HomeAlt,
	loader: async ({ context: { session } }) => {
		return { session };
	},
});

function HomeAlt() {
	const { session } = Route.useLoaderData();

	// Track page scrolling
	useScrollTracking({
		metadata: {
			page: "index",
			hasSession: !!session,
		},
	});

	return (
		<div
			className="relative font-inter"
			style={{
				background: "url('/launch/bg.svg') no-repeat top / 100% 800px",
			}}
		>
			<PageHeader />

			<section className="mt-12 md:mt-24 max-w-6xl mx-auto px-2">
				<div className="max-w-[1000px]">
					<h1 className="text-3xl md:text-[5rem] font-semibold tracking-wide">
						Become AWS Cloud Certified the Smart Way
					</h1>
					<div className="mt-6 md:text-xl">
						AI that adapts to what you know and fills the gaps. No more generic
						courses or passive video watching. Start for free.
					</div>
				</div>
			</section>

			<section className="my-24 max-w-6xl mx-2 md:mx-auto flex flex-col md:flex-row gap-10 items-center">
				<div>
					<h2 className="text-4xl">Why AI Changes Everything</h2>
					<div className="mt-6">
						Traditional cert prep—video courses, textbooks, practice
						dumps—treats everyone the same. AI tutoring adapts to you in real
						time, creating a learning experience that's fundamentally different.
					</div>
					<div className="mt-10 grid grid-cols-[24px_auto] gap-x-2 gap-y-6">
						<img src="/launch/bluecheck.svg" alt="check" className="w-6 h-6" />
						<div>
							<div className="font-semibold">Adaptive Learning</div>
							<div className="text-sm text-[#373E43] mt-1">
								The AI continuously assesses your understanding and adjusts
								difficulty, pacing, and content focus based on your performance.
							</div>
						</div>
						<img src="/launch/bluecheck.svg" alt="check" className="w-6 h-6" />
						<div>
							<div className="font-semibold">Instant Contextual Feedback</div>
							<div className="text-sm text-[#373E43] mt-1">
								Get immediate, detailed explanations when you answer
								incorrectly—not just "wrong," but why it's wrong and how to
								think about it correctly.
							</div>
						</div>
						<img src="/launch/bluecheck.svg" alt="check" className="w-6 h-6" />
						<div>
							<div className="font-semibold">Skip What You Know</div>
							<div className="text-sm text-[#373E43] mt-1">
								AI identifies your existing knowledge and focuses your time on
								actual gaps—no more sitting through material you've already
								mastered.
							</div>
						</div>
						<img src="/launch/bluecheck.svg" alt="check" className="w-6 h-6" />
						<div>
							<div className="font-semibold">Ask Follow-Up Questions</div>
							<div className="text-sm text-[#373E43] mt-1">
								Unlike static content, you can ask the AI to clarify, explain
								differently, or dive deeper into any concept at any time.
							</div>
						</div>
					</div>
				</div>
				<div className="max-w-full md:max-w-1/2 w-[450px] md:h-[450px] p-4 md:p-0 rounded-2xl bg-[url('/launch/screenshot-bg.svg')] shrink-0 flex items-center justify-center">
					<img
						src="/launch/screenshot.svg"
						alt="knowledge gap guide screenshot"
					/>
				</div>
			</section>

			<section className="py-20 my-12 max-w-6xl mx-auto px-6">
				<h2 className="text-4xl font-semibold text-center">
					AWS Certification Paths
				</h2>
				<div className="text-center max-w-2xl mx-auto mt-4 mb-16">
					Cloud Practitioner is just the beginning. We offer AI-driven prep for
					every AWS certification—pick your path and keep building.
				</div>

				<div className="space-y-12">
					{Object.entries(CERTIFICATIONS).map(([key, level]) => (
						<div key={key}>
							<div className="flex items-center gap-3 mb-4">
								<div
									className="w-3 h-3 rounded-full"
									style={{ backgroundColor: level.color }}
								/>
								<h3 className="text-lg font-semibold text-[#373E43]">
									{level.label}
								</h3>
								<div
									className="flex-1 h-px"
									style={{
										background: `linear-gradient(to right, ${level.color}4D, transparent)`,
									}}
								/>
							</div>
							<div
								className={`grid grid-cols-1 gap-4 ${
									key === "associate"
										? "md:grid-cols-2 lg:grid-cols-3"
										: key === "specialty"
											? "md:grid-cols-3"
											: "md:grid-cols-2"
								}`}
							>
								{level.certs.map((cert, index) => (
									<Link
										key={index}
										to="/certifications"
										className="group p-5 rounded-2xl border border-[#EAEAEA] bg-white hover:shadow-lg transition-all"
										style={
											{
												"--hover-color": level.color,
											} as React.CSSProperties
										}
										onMouseEnter={(e) => {
											e.currentTarget.style.borderColor = level.color;
										}}
										onMouseLeave={(e) => {
											e.currentTarget.style.borderColor = "#EAEAEA";
										}}
									>
										<div className="flex items-start justify-between">
											<div
												className="font-semibold text-lg transition-colors"
												style={
													{
														"--hover-color": level.color,
													} as React.CSSProperties
												}
											>
												{cert.name}
											</div>
											<svg
												className="w-5 h-5 text-[#CACACA] group-hover:translate-x-1 transition-all"
												fill="none"
												viewBox="0 0 24 24"
												stroke="currentColor"
											>
												<path
													strokeLinecap="round"
													strokeLinejoin="round"
													strokeWidth={2}
													d="M9 5l7 7-7 7"
												/>
											</svg>
										</div>
										<div className="text-sm text-[#6B7280] mt-2">
											{cert.desc}
										</div>
									</Link>
								))}
							</div>
						</div>
					))}
				</div>
			</section>

			<section className="my-24 max-w-6xl mx-auto">
				<div className="text-center text-4xl font-semibold">
					See your journey, step by step:
				</div>
				<div className="grid grid-cols-1 md:grid-cols-[repeat(2,_440px)] gap-2 md:gap-8 mt-12 mx-2 md:mx-auto w-fit">
					<div
						className="p-8 rounded-3xl border border-[#EAEAEA] bg-white flex flex-col items-start h-[400px]"
						style={{
							background:
								"url(/launch/job1.png) no-repeat bottom right / cover",
						}}
					>
						<div className="rounded-lg bg-[#009AFF] px-2.5 py-1.5 text-white font-semibold">
							1
						</div>
						<div className="text-2xl font-semibold my-2">
							Earn Your Cloud Practitioner
						</div>
						<div className="text-sm">
							Master the fundamentals of AWS Cloud concepts, services, and best
							practices. Perfect for building your cloud foundation.
						</div>
						<div className="grow" />
						<div className="rounded-3xl bg-white flex flex-col gap-1 p-4">
							<div className="flex gap-2 items-center">
								<div className="text-sm font-semibold">Entry Roles:</div>
								<div className="rounded-lg bg-[#EFEFEF] px-2.5 py-1 text-xs">
									$70k - $90k
								</div>
							</div>
							<div className="text-xs">
								Cloud Support Associate, Junior Cloud Engineer, AWS Sales
								Specialist
							</div>
						</div>
					</div>

					<div
						className="p-8 rounded-3xl border border-[#EAEAEA] bg-white flex flex-col items-start h-[400px]"
						style={{
							background:
								"url(/launch/job2.png) no-repeat bottom right / cover",
						}}
					>
						<div className="rounded-lg bg-[#737EFE] px-2.5 py-1.5 text-white font-semibold">
							2
						</div>
						<div className="text-2xl font-semibold my-2">
							Advance to Associate Level
						</div>
						<div className="text-sm">
							Build on your foundation with Solutions Architect or Developer
							Associate certifications for hands-on technical roles.
						</div>
						<div className="grow" />
						<div className="rounded-3xl bg-white flex flex-col gap-1 p-4">
							<div className="flex gap-2 items-center">
								<div className="text-sm font-semibold">Mid-Level Roles:</div>
								<div className="rounded-lg bg-[#EFEFEF] px-2.5 py-1 text-xs">
									$90k - $130k
								</div>
							</div>
							<div className="text-xs">
								Cloud Engineer, Solutions Architect, DevOps Engineer
							</div>
						</div>
					</div>

					<div
						className="p-8 rounded-3xl border border-[#EAEAEA] bg-white flex flex-col items-start h-[400px]"
						style={{
							background:
								"url(/launch/job3.png) no-repeat bottom right / cover",
						}}
					>
						<div className="rounded-lg bg-[#FD720C] px-2.5 py-1.5 text-white font-semibold">
							3
						</div>
						<div className="text-2xl font-semibold my-2">
							Reach Professional Level
						</div>
						<div className="text-sm">
							Professional certifications position you for senior leadership and
							specialized roles in cloud architecture.
						</div>
						<div className="grow" />
						<div className="rounded-3xl bg-white flex flex-col gap-1 p-4">
							<div className="flex gap-2 items-center">
								<div className="text-sm font-semibold">Senior Roles:</div>
								<div className="rounded-lg bg-[#EFEFEF] px-2.5 py-1 text-xs">
									$130k - $200k
								</div>
							</div>
							<div className="text-xs">
								Principal Architect, Cloud Consultant, Technical Director
							</div>
						</div>
					</div>

					<div
						className="p-8 rounded-3xl border border-[#EAEAEA] bg-white flex flex-col items-start h-[400px]"
						style={{
							background:
								"url(/launch/job4.png) no-repeat bottom right / cover",
						}}
					>
						<div className="rounded-lg bg-[#FF8F3A] px-2.5 py-1.5 text-white font-semibold">
							4
						</div>
						<div className="text-2xl font-semibold my-2">
							Become an AWS Expert
						</div>
						<div className="text-sm">
							Specialty certifications in Security, Machine Learning, or
							Networking make you an indispensable AWS expert.
						</div>
						<div className="grow" />
						<div className="rounded-3xl bg-white flex flex-col gap-1 p-4">
							<div className="flex gap-2 items-center">
								<div className="text-sm font-semibold">Expert Roles:</div>
								<div className="rounded-lg bg-[#EFEFEF] px-2.5 py-1 text-xs">
									$200k+
								</div>
							</div>
							<div className="text-xs">
								Chief Cloud Officer, Independent Consultant, Startup cTO
							</div>
						</div>
					</div>
				</div>
			</section>

			<section className="my-24 max-w-6xl mx-auto">
				<div className="text-center text-4xl font-semibold">
					The Old Way vs. The AI Way
				</div>
				<div className="text-center max-w-2xl mx-auto mt-6">
					Most people prepare for AWS certifications the same way they did 10
					years ago. Here's why that doesn't make sense anymore.
				</div>
				<div className="grid grid-cols-1 md:grid-cols-[repeat(2,_440px)] gap-2 md:gap-8 mt-12 mx-2 md:mx-auto md:w-fit">
					<div className="p-6 rounded-3xl border border-[#EAEAEA] bg-white flex flex-col gap-8 items-start">
						<div
							className="rounded-3xl p-6 flex items-end"
							style={{
								background:
									"url(/launch/accelerate-1.png) no-repeat center / cover, #EFEFEF",
								width: "100%",
								height: "200px",
							}}
						>
							<div className="font-semibold text-2xl max-w-1/2">
								Traditional Learning
							</div>
						</div>
						<ul className="flex flex-col gap-3">
							<li className="flex gap-2 items-start">
								<img
									src="/launch/grayx.svg"
									alt="Gray X"
									className="w-6 h-6 shrink-0"
								/>
								<div className="text-xs text-[#373E43]">
									<span className="font-semibold">
										One-size-fits-all content
									</span>{" "}
									— video courses and study guides cover everything, whether you
									need it or not
								</div>
							</li>
							<li className="flex gap-2 items-start">
								<img
									src="/launch/grayx.svg"
									alt="Gray X"
									className="w-6 h-6 shrink-0"
								/>
								<div className="text-xs text-[#373E43]">
									<span className="font-semibold">Passive consumption</span> —
									watching videos and reading docs doesn't build exam-ready
									recall
								</div>
							</li>
							<li className="flex gap-2 items-start">
								<img
									src="/launch/grayx.svg"
									alt="Gray X"
									className="w-6 h-6 shrink-0"
								/>
								<div className="text-xs text-[#373E43]">
									<span className="font-semibold">
										Delayed, shallow feedback
									</span>{" "}
									— practice tests show right/wrong but rarely explain the
									reasoning
								</div>
							</li>
							<li className="flex gap-2 items-start">
								<img
									src="/launch/grayx.svg"
									alt="Gray X"
									className="w-6 h-6 shrink-0"
								/>
								<div className="text-xs text-[#373E43]">
									<span className="font-semibold">Can't ask questions</span> —
									stuck on a concept? You're on your own to figure it out
								</div>
							</li>
							<li className="flex gap-2 items-start">
								<img
									src="/launch/grayx.svg"
									alt="Gray X"
									className="w-6 h-6 shrink-0"
								/>
								<div className="text-xs text-[#373E43]">
									<span className="font-semibold">No memory optimization</span>{" "}
									— no intelligent spacing or repetition to maximize retention
								</div>
							</li>
						</ul>
					</div>

					<div className="p-6 rounded-3xl border border-[#EAEAEA] bg-white flex flex-col gap-8 items-start">
						<div
							className="rounded-3xl p-6 flex items-end"
							style={{
								background:
									"url(/launch/accelerate-2.png) no-repeat center / cover, #EFEFEF",
								width: "100%",
								height: "200px",
							}}
						>
							<div className="font-semibold text-2xl max-w-1/2">
								AI-Powered Learning
							</div>
						</div>
						<ul className="flex flex-col gap-3">
							<li className="flex gap-2 items-start">
								<img
									src="/launch/orangecheck.svg"
									alt="check"
									className="w-6 h-6 shrink-0"
								/>
								<div className="text-xs text-[#373E43]">
									<span className="font-semibold">Adaptive difficulty</span> —
									AI adjusts complexity based on your responses, keeping you in
									the optimal learning zone
								</div>
							</li>
							<li className="flex gap-2 items-start">
								<img
									src="/launch/orangecheck.svg"
									alt="check"
									className="w-6 h-6 shrink-0"
								/>
								<div className="text-xs text-[#373E43]">
									<span className="font-semibold">Active engagement</span> —
									interactive Q&A forces retrieval practice, which research
									shows dramatically improves retention
								</div>
							</li>
							<li className="flex gap-2 items-start">
								<img
									src="/launch/orangecheck.svg"
									alt="check"
									className="w-6 h-6 shrink-0"
								/>
								<div className="text-xs text-[#373E43]">
									<span className="font-semibold">
										Instant contextual feedback
									</span>{" "}
									— understand exactly why an answer is correct or incorrect,
									with explanations tailored to your level
								</div>
							</li>
							<li className="flex gap-2 items-start">
								<img
									src="/launch/orangecheck.svg"
									alt="check"
									className="w-6 h-6 shrink-0"
								/>
								<div className="text-xs text-[#373E43]">
									<span className="font-semibold">
										Conversational clarification
									</span>{" "}
									— ask follow-up questions, request different explanations,
									explore tangents
								</div>
							</li>
							<li className="flex gap-2 items-start">
								<img
									src="/launch/orangecheck.svg"
									alt="check"
									className="w-6 h-6 shrink-0"
								/>
								<div className="text-xs text-[#373E43]">
									<span className="font-semibold">Intelligent review</span> — AI
									resurfaces concepts you're struggling with at optimal
									intervals for long-term memory
								</div>
							</li>
						</ul>
					</div>
				</div>
			</section>

			<section className="bg-[url('/launch/cta-bg.svg')] bg-cover bg-center py-12 md:py-32">
				<div className="max-w-4xl mx-auto px-4 text-center">
					<h2 className="text-5xl font-semibold">Ready to Get Started?</h2>
					<div className="mt-4 text-lg max-w-2xl mx-auto">
						Experience what AI-powered learning feels like. Start chapter 1 free
						and see how adaptive tutoring can accelerate your certification
						journey.
					</div>
					<ul className="flex flex-col md:flex-row justify-center gap-4 md:gap-8 text-sm items-center mt-4">
						<li>
							<img
								src="/launch/check.svg"
								alt="check"
								className="w-4 h-4 inline-block mr-1"
							/>
							Adaptive AI tutor
						</li>
						<li>
							<img
								src="/launch/check.svg"
								alt="check"
								className="w-4 h-4 inline-block mr-1"
							/>
							Instant contextual feedback
						</li>
						<li>
							<img
								src="/launch/check.svg"
								alt="check"
								className="w-4 h-4 inline-block mr-1"
							/>
							Learn only what you need
						</li>
					</ul>

					<div className="mt-12 pt-8 border-t border-black/10">
						<div className="text-sm font-medium text-[#373E43] mb-4">
							Choose your certification path
						</div>
						<div className="grid grid-cols-2 md:grid-cols-4 gap-2">
							{ALL_CERTS_FLAT.map((cert, index) => (
								<Link
									key={index}
									to="/certifications"
									className="group px-3 py-2 rounded-xl bg-white/80 hover:bg-white border border-transparent hover:border-[#EAEAEA] hover:shadow-md transition-all text-left"
								>
									<div className="flex items-center gap-2">
										<div
											className="w-2 h-2 rounded-full shrink-0"
											style={{ backgroundColor: cert.color }}
										/>
										<span className="text-sm font-medium truncate">
											{cert.name}
										</span>
									</div>
									<div className="text-xs text-[#6B7280] mt-0.5 pl-4">
										{cert.level}
									</div>
								</Link>
							))}
						</div>
					</div>
				</div>
			</section>

			<PageFooter />
		</div>
	);
}
