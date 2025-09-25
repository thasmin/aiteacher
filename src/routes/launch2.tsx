import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { z } from "zod";
import { useToast } from "../components/ToastContext";
import { getSession } from "../lib/auth";
import { authClient } from "../lib/authClient";
import db from "../lib/db/db";

const loadChapters = createServerFn({ method: "GET" }).handler(async () => {
	const session = await getSession();
	return db
		.selectFrom("chapters as c")
		.leftJoin("hasAccess as ha", (eb) =>
			eb
				.onRef("c.id", "=", "ha.chapterId")
				.on("ha.userId", "=", session?.userId ?? ""),
		)
		.where("titleId", "=", 1)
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

const updateEmailFn = createServerFn({ method: "POST" })
	.validator(z.string())
	.handler(async ({ data: email }) => {
		const parsed = z.email().safeParse(email);
		if (!parsed.success) throw new Error("Please enter a valid email address.");
		const session = await getSession();
		if (!session) return;
		const dupeEmail = await db
			.selectFrom("users")
			.where("email", "=", email)
			.where("id", "!=", session.userId)
			.select("id")
			.executeTakeFirst();
		if (dupeEmail) throw new Error("That email address is already taken.");
		const userId = await db
			.updateTable("users")
			.set({ name: "", email, isAnonymous: false })
			.where("id", "=", session.userId)
			.where("isAnonymous", "=", true)
			.returning("id")
			.executeTakeFirst();
		if (!userId) throw new Error("Failed to update user.");
	});

export const Route = createFileRoute("/launch2")({
	component: HomeAlt,
	loader: async () => {
		return { chapters: await loadChapters() };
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

function HomeAlt() {
	const { chapters } = Route.useLoaderData();
	const [email, setEmail] = useState("");
	const [isStarting, setIsStarting] = useState(false);
	const navigate = useNavigate();
	const toast = useToast();

	const session = useQuery({
		queryKey: ["session"],
		queryFn: () => authClient.getSession().then((s) => s.data),
	});

	const updateEmailMutation = useMutation({
		mutationFn: useServerFn(updateEmailFn),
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

			const currentSession = await authClient.getSession().then((s) => s.data);
			if (!currentSession) await authClient.signIn.anonymous();
			await updateEmailMutation.mutateAsync({ data: email });

			navigate({
				to: "/certification/$titleSlug/chapter/$chapterSlug",
				params: {
					titleSlug: "aws-certified-cloud-practitioner", // hardcoded for title with id=1
					chapterSlug: firstChapter.slug,
				},
			});
		} catch (error) {
			authClient.signOut();
			toast.show(error.message ?? "Failed to start learning", {
				type: "error",
			});
			setIsStarting(false);
		}
	};

	return (
		<div
			className="relative font-inter"
			style={{
				background: "url('/launch/bg.svg') no-repeat top / contain",
			}}
		>
			<header className="max-w-6xl mx-auto flex flex-col sm:flex-row gap-2 justify-between items-center p-4 md:p-8">
				<div className="font-geist text-2xl tracking-tight">
					<b>Knowledge Gap</b> Guide
				</div>
				<div className="flex gap-5 sm:gap-10 items-center">
					{session.isLoading && <div className="py-2">&nbsp;</div>}
					{!session.isLoading &&
						(session.data ? (
							<Link
								to="/todo"
								viewTransition
								className="rounded-3xl bg-[#222222] text-white px-4 py-2"
							>
								Continue Learning
							</Link>
						) : (
							<Link
								to="/login"
								viewTransition
								className="text-sm sm:text-base py-2"
							>
								Login
							</Link>
						))}
				</div>
			</header>

			<section className="mt-12 sm:mt-24 max-w-[900px] mx-auto px-2">
				<h1 className="text-3xl sm:text-7xl">
					Become AWS Cloud Certified the Smart Way
				</h1>
				<div className="mt-6 sm:text-xl">
					Let AI pinpoint exactly what you need to know. Start for free, no
					credit card required.
				</div>
				<div className="mt-12 rounded-full bg-white flex w-fit border border-[#EAEAEA]">
					{session.isLoading && (
						<div className="text-sm sm:text-base px-3 sm:px-6 py-2 sm:py-4 w-[200px] sm:w-[330px] rounded-l-full">
							Loading...
						</div>
					)}
					{!session.isLoading && session.data?.user && (
						<Link
							to="/todo"
							viewTransition
							className="rounded-3xl bg-[#222222] text-white px-8 py-4 w-[200px] sm:w-[330px] text-center"
						>
							Continue Learning
						</Link>
					)}
					{!session.isLoading && !session.data && (
						<>
							<input
								className="text-sm sm:text-base px-3 sm:px-6 py-2 sm:py-4 w-[200px] sm:w-[330px] rounded-l-full focus:outline-none focus-visible:outline-[#009AFF]"
								placeholder="Email address"
								type="email"
								value={email}
								onChange={(e) => setEmail(e.target.value)}
								onKeyDown={(e) => {
									if (e.key === "Enter" && !isStarting && email.trim()) {
										handleStartLearning();
									}
								}}
							/>
							<button
								type="button"
								onClick={handleStartLearning}
								disabled={isStarting || !email.trim()}
								className="text-sm sm:text-base rounded-full bg-[#009AFF] border-[#008DE9] text-white px-4 sm:px-8 py-2 sm:py-4 disabled:opacity-50 disabled:cursor-not-allowed"
							>
								Start chapter 1
							</button>
						</>
					)}
				</div>
			</section>

			<section className="my-12 sm:my-24 max-w-6xl mx-2 sm:mx-auto bg-white rounded-2xl px-7 sm:px-14 py-3 sm:py-6 flex flex-col sm:flex-row gap-10 items-center border border-[#EAEAEA]">
				<div>
					<h2 className="text-4xl">
						Welcome to the future of AWS certification prep.
					</h2>
					<div className="mt-6">
						This isn’t just another study guide—it’s your personalized,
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
				<div className="max-w-full md:max-w-1/2 w-[450px] sm:h-[450px] p-4 sm:p-0 rounded-2xl bg-[url('/launch/screenshot-bg.svg')] shrink-0 flex items-center justify-center">
					<img
						src="/launch/screenshot.svg"
						alt="knowledge gap guide screenshot"
					/>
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
						Your AWS Cloud Practitioner path is broken into focused chapters so
						you can learn step by step, without getting overwhelmed:
					</div>
					<div className="grid sm:grid-cols-3 gap-7 mt-12">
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

			<section className="bg-[url('/launch/cta-bg.svg')] bg-cover bg-center py-12 md:py-32">
				<div className="max-w-2xl mx-auto px-2">
					<h2 className="text-4xl font-semibold">Ready to Earn Your CCP?</h2>
					<div className="mt-4 text-lg">
						Join thousands who have successfully transitioned to cloud careers
						with the AWS Certified Cloud Practitioner certification.
					</div>
					<div className="my-6 rounded-full bg-white flex w-fit">
						{session.isLoading && (
							<div className="text-sm sm:text-base px-3 sm:px-6 py-2 sm:py-4 w-[200px] sm:w-[330px] rounded-l-full">
								Loading...
							</div>
						)}
						{!session.isLoading && session.data?.user && (
							<Link
								to="/todo"
								viewTransition
								className="rounded-3xl bg-[#222222] text-white px-8 py-4 w-[200px] sm:w-[330px] text-center"
							>
								Continue Learning
							</Link>
						)}
						{!session.isLoading && !session.data && (
							<>
								<input
									className="text-sm sm:text-base px-3 sm:px-6 py-2 sm:py-4 w-[200px] sm:w-[330px] focus:outline-none focus-visible:outline-[#009AFF]"
									placeholder="Email address"
									type="email"
									value={email}
									onChange={(e) => setEmail(e.target.value)}
									onKeyDown={(e) => {
										if (e.key === "Enter" && email.trim())
											handleStartLearning();
									}}
								/>
								<button
									type="button"
									onClick={handleStartLearning}
									disabled={isStarting || !email.trim()}
									className="text-sm sm:text-base rounded-full bg-[#009AFF] border-[#008DE9] text-white px-4 sm:px-8 py-2 sm:py-4 disabled:opacity-50 disabled:cursor-not-allowed"
								>
									Start your CCP certification
								</button>
							</>
						)}
					</div>
					<ul className="flex flex-col sm:flex-row justify-between text-sm items-center gap-2 sm:gap-0">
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

			<footer className="py-8 text-sm text-center text-[#6E7376] flex flex-col sm:flex-row justify-between items-center gap-4 sm:gap-0 max-w-6xl mx-auto px-2">
				<div className="flex items-center gap-1">
					© 2025
					<div className="font-geist text-xl tracking-tight">
						<b>Knowledge Gap</b> Guide
					</div>
				</div>
				<div className="flex flex-col items-center sm:items-end gap-3">
					<div className="flex gap-10 mb-2 font-semibold">
						{session.data ? (
							<Link
								to="/todo"
								viewTransition
								className="rounded-3xl bg-[#222222] text-white px-4 py-2"
							>
								Continue Learning
							</Link>
						) : (
							<Link
								to="/login"
								viewTransition
								className="rounded-3xl bg-[#222222] text-white px-4 py-2"
							>
								Login
							</Link>
						)}
					</div>
					<div className="flex gap-5 text-xs">
						<Link to="/tos">Terms of Service</Link>
						<Link to="/privacy">Privacy Policy</Link>
					</div>
				</div>
			</footer>
		</div>
	);
}
