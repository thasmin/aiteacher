import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useState } from "react";
import PageFooter from "../components/PageFooter";
import PageHeader from "../components/PageHeader";
import { useToast } from "../components/ToastContext";
import { useScrollTracking } from "../hooks/useScrollTracking";
import { getSession } from "../lib/auth";
import { authClient } from "../lib/authClient";
import db from "../lib/db/db";
import { getErrorMessage } from "../lib/errors";

const loadChapters = createServerFn({ method: "GET" }).handler(async () => {
	const session = await getSession();
	return db
		.selectFrom("chapters as c")
		.leftJoin("hasAccess as ha", (eb) =>
			eb
				.onRef("c.id", "=", "ha.chapterId")
				.on("ha.userId", "=", session?.userId ?? ""),
		)
		.where("titleId", "=", 7)
		.select((eb) => [
			"c.id",
			"c.name",
			"c.slug",
			"c.description",
			eb.fn
				.coalesce(
					"ha.hasAccess",
					eb.case().when("c.num", "=", 1).then(true).else(false).end(),
				)
				.as("hasAccess"),
		])
		.orderBy("c.num", "asc")
		.execute();
});

export const Route = createFileRoute("/aws-certified-solutions-architect")({
	component: SolutionsArchitectLanding,
	loader: async ({ context: { session } }) => {
		return { chapters: await loadChapters(), session };
	},
});

const LockedIcon = () => (
	<svg width="20" height="21" viewBox="0 0 20 21" fill="none">
		<path
			d="M5.83325 8.83329V7.16663C5.83325 4.40829 6.5277 2.16663 9.99992 2.16663C13.4721 2.16663 14.1666 4.40829 14.1666 7.16663V8.83329"
			stroke="#001726"
			strokeWidth="1.6"
			strokeMiterlimit="10"
		/>
		<path
			d="M10.0001 15.9167C11.1507 15.9167 12.0834 14.9839 12.0834 13.8333C12.0834 12.6827 11.1507 11.75 10.0001 11.75C8.84949 11.75 7.91675 12.6827 7.91675 13.8333C7.91675 14.9839 8.84949 15.9167 10.0001 15.9167Z"
			stroke="#001726"
			strokeWidth="1.6"
			strokeMiterlimit="10"
		/>
		<path
			d="M13.75 18.8334H6.25C3.25 18.8334 2.5 18 2.5 14.6667V13C2.5 9.66671 3.25 8.83337 6.25 8.83337H13.75C16.75 8.83337 17.5 9.66671 17.5 13V14.6667C17.5 18 16.75 18.8334 13.75 18.8334Z"
			stroke="#001726"
			strokeWidth="1.6"
			strokeMiterlimit="10"
		/>
	</svg>
);

const UnlockedIcon = () => (
	<svg width="20" height="21" viewBox="0 0 20 21" fill="none">
		<path
			d="M5.83325 8.83329V7.16663C5.83325 4.40829 6.5277 2.16663 9.99992 2.16663C12.7632 2.16663 13.8975 3.46979 14.1231 5.49996C14.1526 5.76571 14.1666 6.04392 14.1666 6.33329"
			stroke="#001726"
			strokeWidth="1.6"
			strokeMiterlimit="10"
		/>
		<path
			d="M10.0001 15.9167C11.1507 15.9167 12.0834 14.9839 12.0834 13.8333C12.0834 12.6827 11.1507 11.75 10.0001 11.75C8.84949 11.75 7.91675 12.6827 7.91675 13.8333C7.91675 14.9839 8.84949 15.9167 10.0001 15.9167Z"
			stroke="#001726"
			strokeWidth="1.6"
			strokeMiterlimit="10"
		/>
		<path
			d="M13.75 18.8334H6.25C3.25 18.8334 2.5 18 2.5 14.6667V13C2.5 9.66671 3.25 8.83337 6.25 8.83337H13.75C16.75 8.83337 17.5 9.66671 17.5 13V14.6667C17.5 18 16.75 18.8334 13.75 18.8334Z"
			stroke="#001726"
			strokeWidth="1.6"
			strokeMiterlimit="10"
		/>
	</svg>
);

interface ChapterTileProps {
	isLocked: boolean;
	title: string;
	description: string;
	chapterNumber: number;
}
const ChapterTile: React.FC<ChapterTileProps> = ({
	isLocked,
	title,
	description,
	chapterNumber,
}) => {
	return (
		<div className="p-6 rounded-3xl border border-[#EAEAEA] bg-white">
			<div className="flex items-start">
				<img
					src={`/launch/chapter${chapterNumber % 9}.svg`}
					alt=""
					className="w-12 h-12"
				/>
				<div className="grow" />
				<div className="flex items-center h-8 mr-2">
					{isLocked ? <LockedIcon /> : <UnlockedIcon />}
					<div className="text-xs font-semibold uppercase ml-0.5">
						{isLocked ? "LOCKED" : "UNLOCKED"}
					</div>
				</div>
				<div className="rounded-lg bg-[#001726] px-2.5 py-1.5 ml-1 text-white text-sm font-medium uppercase">
					CHAPTER {chapterNumber}
				</div>
			</div>
			<div className="mt-4 font-semibold text-lg">{title}</div>
			<div className="mt-2 text-sm text-[#373E43]">{description}</div>
		</div>
	);
};

interface EmailStartFormProps {
	email: string;
	setEmail: (email: string) => void;
	hasSession: boolean;
	isStarting: boolean;
	onAction: () => void;
	buttonText: string;
}

const EmailStartForm: React.FC<EmailStartFormProps> = ({
	email,
	setEmail,
	hasSession,
	isStarting,
	onAction,
	buttonText,
}) => {
	if (hasSession)
		return (
			<Link
				to="/todo"
				viewTransition
				className="block rounded-3xl bg-[#222222] text-white px-8 py-4 w-[200px] md:w-[330px] text-center"
			>
				Continue Learning
			</Link>
		);
	return (
		<div className="bg-white rounded-full w-fit">
			<input
				className="text-sm md:text-base px-3 md:px-6 py-2 md:py-4 w-[200px] md:w-[330px] rounded-l-full focus:outline-none focus-visible:outline-[#009AFF]"
				placeholder="Email address"
				type="email"
				value={email}
				onChange={(e) => setEmail(e.target.value)}
				onKeyDown={(e) => {
					if (e.key === "Enter" && !isStarting && email.trim()) onAction();
				}}
			/>
			<button
				type="button"
				onClick={onAction}
				disabled={isStarting || email.trim().length === 0}
				className="text-sm md:text-base rounded-full bg-[#009AFF] border-[#008DE9] text-white px-4 md:px-8 py-2 md:py-4"
			>
				{buttonText}
			</button>
		</div>
	);
};

function SolutionsArchitectLanding() {
	const { chapters, session } = Route.useLoaderData();
	const [email, setEmail] = useState("");
	const [isStarting, setIsStarting] = useState(false);
	const navigate = useNavigate();
	const toast = useToast();

	// Track page scrolling
	useScrollTracking({
		metadata: {
			page: "aws-certified-solutions-architect",
			hasSession: !!session,
		},
	});

	const handleStartLearning = async () => {
		if (isStarting) return;

		if (!email.trim())
			return toast.show("Please enter your email address", { type: "error" });

		try {
			setIsStarting(true);

			const firstChapter = chapters.find((chapter) => chapter.hasAccess);
			if (!firstChapter)
				return toast.show("No accessible chapter found", { type: "error" });

			await authClient.oneStepSignUp({ email });

			navigate({
				to: "/certification/$titleSlug/chapter/$chapterSlug",
				params: {
					titleSlug: "aws-certified-solutions-architect",
					chapterSlug: firstChapter.slug,
				},
			});
		} catch (error) {
			authClient.signOut();
			toast.show(getErrorMessage(error) ?? "Failed to start learning", {
				type: "error",
			});
			setIsStarting(false);
		}
	};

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
						Become a Certified AWS Solutions Architect
					</h1>
					<div className="mt-6 md:text-xl">
						Let AI pinpoint exactly what you need to know. Start for free, no
						credit card required.
					</div>
					<div className="mt-12 rounded-full bg-white flex w-fit border border-[#EAEAEA]">
						<EmailStartForm
							email={email}
							setEmail={setEmail}
							hasSession={!!session}
							isStarting={isStarting}
							onAction={handleStartLearning}
							buttonText="Start chapter 1"
						/>
					</div>
				</div>
			</section>

			<section className="my-24 max-w-6xl mx-auto px-2">
				<div className="p-8 md:p-12 rounded-3xl border border-[#EAEAEA] bg-white">
					<h2 className="text-3xl md:text-4xl font-semibold mb-6">
						About the AWS Solutions Architect - Associate Exam
					</h2>
					<div className="space-y-6 text-[#373E43]">
						<p>
							The AWS Certified Solutions Architect - Associate certification
							validates your ability to design and implement distributed systems
							on AWS. This intermediate-level certification demonstrates your
							understanding of how to build secure, scalable, and cost-effective
							cloud solutions.
						</p>

						<div>
							<h3 className="text-xl font-semibold text-[#001726] mb-3">
								What You'll Be Tested On
							</h3>
							<p className="mb-2">The exam covers four key domains:</p>
							<ul className="list-disc list-inside space-y-1 ml-2">
								<li>Design Resilient Architectures (25% of exam)</li>
								<li>Design High-Performing Architectures (25% of exam)</li>
								<li>
									Design Secure Applications and Architectures (30% of exam)
								</li>
								<li>Design Cost-Optimized Architectures (20% of exam)</li>
							</ul>
						</div>

						<div className="bg-[#F8F8F8] p-6 rounded-2xl">
							<p className="text-sm">
								There is a one-time fee of{" "}
								<span className="text-xl font-bold text-[#001726]">
									$150 USD
								</span>{" "}
								to take the certification exam through AWS.
							</p>
						</div>

						<div>
							<h3 className="text-xl font-semibold text-[#001726] mb-3">
								Who Should Take This Exam
							</h3>
							<p className="mb-3">
								AWS recommends at least 1 year of hands-on experience designing
								cloud solutions using AWS services before taking this exam. You
								do not need to have earned another certification to take this
								exam.
							</p>
							<p>
								If you don't have any IT work experience, you may benefit from
								first earning the{" "}
								<Link
									to="/aws-certified-cloud-practitioner"
									className="text-blue-500 underline"
								>
									AWS Certified Cloud Practitioner
								</Link>{" "}
								to build foundational knowledge of AWS Cloud before attempting
								the Solutions Architect - Associate certification.
							</p>
						</div>
					</div>
				</div>
			</section>

			<section className="my-24 max-w-6xl mx-2 md:mx-auto flex flex-col md:flex-row gap-10 items-center">
				<div>
					<h2 className="text-4xl">
						Welcome to the future of AWS certification prep.
					</h2>
					<div className="mt-6">
						This isn't just another study guide—it's your personalized,
						AI-driven path designed to save time, cut out the fluff, and keep
						you focused on what actually matters.
					</div>
					<div className="mt-10 grid grid-cols-[24px_auto] gap-x-2 gap-y-4">
						<img src="/launch/bluecheck.svg" alt="check" className="w-6 h-6" />
						<div className="font-semibold">Skip what you already know</div>
						<img src="/launch/bluecheck.svg" alt="check" className="w-6 h-6" />
						<div className="font-semibold">
							Focus only on your knowledge gaps
						</div>
						<img src="/launch/bluecheck.svg" alt="check" className="w-6 h-6" />
						<div className="font-semibold">
							Get real-time feedback as you learn
						</div>
						<img src="/launch/bluecheck.svg" alt="check" className="w-6 h-6" />
						<div className="font-semibold">
							Move faster and more efficiently toward certification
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
				<div className="relative min-h-[400px] flex items-center justify-center overflow-hidden">
					{/* Background certification names */}
					<div className="absolute inset-0 flex flex-wrap items-center justify-center gap-4 md:gap-8 opacity-15 select-none">
						{[
							{ name: "Cloud Practitioner", rotation: "-rotate-12" },
							{ name: "AI Practitioner", rotation: "rotate-6" },
							{ name: "Machine Learning Engineer", rotation: "-rotate-3" },
							{ name: "Data Engineer", rotation: "rotate-12" },
							{ name: "Developer", rotation: "-rotate-6" },
							{ name: "Solutions Architect", rotation: "rotate-3" },
							{ name: "SysOps Administrator", rotation: "-rotate-12" },
							{ name: "DevOps Engineer", rotation: "rotate-6" },
							{ name: "Advanced Networking", rotation: "-rotate-3" },
							{ name: "Machine Learning", rotation: "rotate-12" },
							{ name: "Security", rotation: "-rotate-6" },
						].map((cert, index) => (
							<Link
								key={index}
								to="/certifications"
								className={`text-2xl md:text-4xl font-bold text-[#001726] ${cert.rotation} hover:opacity-100 transition-opacity cursor-pointer whitespace-nowrap`}
							>
								{cert.name}
							</Link>
						))}
					</div>

					{/* Main content */}
					<div className="relative z-10 text-center max-w-4xl bg-white/95 backdrop-blur-sm px-8 py-12 rounded-3xl shadow-sm">
						<div className="text-2xl md:text-3xl leading-relaxed">
							Solutions Architect is a key milestone. We offer personalized,
							AI-driven prep for every AWS certification.{" "}
							<Link
								to="/certifications"
								className="text-[#009AFF] font-semibold hover:underline"
							>
								Find your next step
							</Link>{" "}
							and keep building your cloud expertise.
						</div>
					</div>
				</div>
			</section>

			<section
				className="py-24"
				style={{
					background:
						"linear-gradient(270deg, #FFF 11.94%, #F8F8F8 50.1%, #FFF 88.26%)",
				}}
			>
				<div className="max-w-6xl mx-auto px-2">
					<h2 className="text-4xl">What you'll learn</h2>
					<div className="mt-4 max-w-2xl">
						Your AWS Solutions Architect path is broken into focused chapters so
						you can learn step by step, without getting overwhelmed:
					</div>
					<div className="grid md:grid-cols-3 gap-7 mt-12">
						{chapters.map((chapter, index) => (
							<ChapterTile
								key={chapter.id}
								chapterNumber={index + 1}
								isLocked={!chapter.hasAccess}
								title={chapter.name}
								description={chapter.description}
							/>
						))}
					</div>
				</div>
			</section>

			<section
				className="my-24 max-w-6xl mx-2 md:mx-auto px-2 md:p-24 rounded-3xl relative"
				style={{
					background: "url(/launch/diploma-bg.svg) no-repeat center / cover",
				}}
			>
				<img
					src="/launch/diploma.png"
					alt="diploma"
					className="absolute right-0 top-1/2 -translate-y-1/2 max-h-3/5 max-w-1/4"
				/>
				<div className="max-w-2xl p-12 md:p-0">
					<div className="text-4xl">Ready to Get Started?</div>
					<div className="mt-4 mb-8">
						Take the first step toward your AWS Solutions Architect
						certification. Enter your email below and we'll send you everything
						you need to begin — free, no credit card required.
					</div>
					<EmailStartForm
						email={email}
						setEmail={setEmail}
						hasSession={!!session}
						isStarting={isStarting}
						onAction={handleStartLearning}
						buttonText="Start chapter 1"
					/>
					<div className="mt-3 text-xs">
						Take the first step toward your AWS Solutions Architect
						certification.
						<br />
						Enter your email below and we'll send you everything you need to
						begin — free, no credit card required.
					</div>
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
							Earn Your Solutions Architect Associate
						</div>
						<div className="text-sm">
							Master the fundamentals of designing distributed systems on AWS.
							Learn to build scalable, resilient, and cost-effective
							architectures.
						</div>
						<div className="grow" />
						<div className="rounded-3xl bg-white flex flex-col gap-1 p-4">
							<div className="flex gap-2 items-center">
								<div className="text-sm font-semibold">Entry Roles:</div>
								<div className="rounded-lg bg-[#EFEFEF] px-2.5 py-1 text-xs">
									$90k - $130k
								</div>
							</div>
							<div className="text-xs">
								Junior Solutions Architect, Cloud Engineer, AWS Consultant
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
							Advance to Professional Level
						</div>
						<div className="text-sm">
							Build on your foundation with the Solutions Architect Professional
							certification for complex enterprise architecture roles.
						</div>
						<div className="grow" />
						<div className="rounded-3xl bg-white flex flex-col gap-1 p-4">
							<div className="flex gap-2 items-center">
								<div className="text-sm font-semibold">Mid-Level Roles:</div>
								<div className="rounded-lg bg-[#EFEFEF] px-2.5 py-1 text-xs">
									$130k - $180k
								</div>
							</div>
							<div className="text-xs">
								Solutions Architect, Senior Cloud Engineer, Technical Lead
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
							Specialize Your Expertise
						</div>
						<div className="text-sm">
							Add specialty certifications in Security, Networking, or Data
							Analytics to become a highly sought-after specialist.
						</div>
						<div className="grow" />
						<div className="rounded-3xl bg-white flex flex-col gap-1 p-4">
							<div className="flex gap-2 items-center">
								<div className="text-sm font-semibold">Senior Roles:</div>
								<div className="rounded-lg bg-[#EFEFEF] px-2.5 py-1 text-xs">
									$180k - $250k
								</div>
							</div>
							<div className="text-xs">
								Principal Architect, Cloud Security Architect, Staff Engineer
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
							Lead as a Cloud Expert
						</div>
						<div className="text-sm">
							Combine multiple certifications and experience to lead cloud
							transformations at the highest levels.
						</div>
						<div className="grow" />
						<div className="rounded-3xl bg-white flex flex-col gap-1 p-4">
							<div className="flex gap-2 items-center">
								<div className="text-sm font-semibold">Expert Roles:</div>
								<div className="rounded-lg bg-[#EFEFEF] px-2.5 py-1 text-xs">
									$250k+
								</div>
							</div>
							<div className="text-xs">
								Chief Architect, VP of Engineering, Independent Consultant
							</div>
						</div>
					</div>
				</div>
			</section>

			<section className="my-24 max-w-6xl mx-auto">
				<div className="text-center text-4xl font-semibold">
					Accelerate your Solutions Architect Success
				</div>
				<div className="text-center max-w-2xl mx-auto mt-6">
					Traditional study methods waste your time. We leverage AI to create
					personalized learning paths specifically for the Solutions Architect
					exam.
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
						<ul className="flex flex-col gap-2">
							<li className="flex gap-2 items-center">
								<img src="/launch/grayx.svg" alt="Gray X" className="w-6 h-6" />
								<div className="text-xs text-[#373E43]">
									Generic study guides that don't fit your background
								</div>
							</li>
							<li className="flex gap-2 items-center">
								<img src="/launch/grayx.svg" alt="Gray X" className="w-6 h-6" />
								<div className="text-xs text-[#373E43]">
									Study 500+ pages of AWS documentation
								</div>
							</li>
							<li className="flex gap-2 items-center">
								<img src="/launch/grayx.svg" alt="Gray X" className="w-6 h-6" />
								<div className="text-xs text-[#373E43]">
									Practice tests that don't explain why answers are wrong
								</div>
							</li>
							<li className="flex gap-2 items-center">
								<img src="/launch/grayx.svg" alt="Gray X" className="w-6 h-6" />
								<div className="text-xs text-[#373E43]">
									High failure rates on first attempt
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
								Our Smart Approach Learning
							</div>
						</div>
						<ul className="flex flex-col gap-2">
							<li className="flex gap-2 items-center">
								<img
									src="/launch/orangecheck.svg"
									alt="Gray X"
									className="w-6 h-6"
								/>
								<div className="text-xs text-[#373E43]">
									AI-generated content tailored to your knowledge level
								</div>
							</li>
							<li className="flex gap-2 items-center">
								<img
									src="/launch/orangecheck.svg"
									alt="Gray X"
									className="w-6 h-6"
								/>
								<div className="text-xs text-[#373E43]">
									Focus only on SA exam topics you need to learn
								</div>
							</li>
							<li className="flex gap-2 items-center">
								<img
									src="/launch/orangecheck.svg"
									alt="Gray X"
									className="w-6 h-6"
								/>
								<div className="text-xs text-[#373E43]">
									Real-time feedback explaining correct and incorrect answers
								</div>
							</li>
							<li className="flex gap-2 items-center">
								<img
									src="/launch/orangecheck.svg"
									alt="Gray X"
									className="w-6 h-6"
								/>
								<div className="text-xs text-[#373E43]">
									Proven success stories with first-attempt passes
								</div>
							</li>
						</ul>
					</div>
				</div>
			</section>

			<section className="bg-[url('/launch/cta-bg.svg')] bg-cover bg-center py-12 md:py-32">
				<div className="max-w-2xl mx-auto px-2 text-center">
					<h2 className="text-5xl font-semibold">Ready to Earn Your SA-A?</h2>
					<div className="mt-4 text-lg">
						Join thousands who have successfully advanced their cloud careers
						with the AWS Certified Solutions Architect certification.
					</div>
					<div className="my-6 rounded-full bg-white flex w-fit">
						<EmailStartForm
							email={email}
							setEmail={setEmail}
							hasSession={!!session}
							isStarting={isStarting}
							onAction={handleStartLearning}
							buttonText="Start chapter 1"
						/>
					</div>
					<ul className="flex flex-col md:flex-row justify-between text-sm items-center gap-2 md:gap-0">
						<li>
							<img
								src="/launch/check.svg"
								alt="check"
								className="w-4 h-4 inline-block mr-1"
							/>
							Access to exclusive study materials
						</li>
						<li>
							<img
								src="/launch/check.svg"
								alt="check"
								className="w-4 h-4 inline-block mr-1"
							/>
							Personalized learning path
						</li>
						<li>
							<img
								src="/launch/check.svg"
								alt="check"
								className="w-4 h-4 inline-block mr-1"
							/>
							Real-time progress tracking
						</li>
					</ul>
				</div>
			</section>
			<PageFooter />
		</div>
	);
}
