import * as Dialog from "@radix-ui/react-dialog";
import * as Progress from "@radix-ui/react-progress";
import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import clsx from "clsx";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { z } from "zod";
import Folder from "../components/Folder";
import Layout from "../components/Layout";
import Paywall from "../components/Paywall";
import { getSession } from "../lib/auth";
import { loadSession } from "../lib/authClient";
import { scoreToGrade } from "../lib/clientUtils";
import { titleQueryOptions } from "../lib/queries";
import { getTitleAssessments } from "../lib/shared/titles";

const loadIndexAssessments = createServerFn({ method: "GET" })
	.validator((titleId: number) => titleId)
	.handler(async ({ data: titleId }) => {
		const session = await getSession();
		if (!session) return [];
		return getTitleAssessments(titleId);
	});

const assessemntsQueryOptions = (titleId: number) => ({
	queryKey: ["title", titleId, "assessments"],
	queryFn: () => loadIndexAssessments({ data: titleId }),
	enabled: !!titleId,
});

export const Route = createFileRoute("/title/$titleId")({
	component: RouteComponent,
	params: z.object({ titleId: z.coerce.number() }),
	loader: async ({ context: { queryClient }, params }) => {
		const session = await loadSession();
		if (!session) throw redirect({ href: "/login" });
		await queryClient.ensureQueryData(assessemntsQueryOptions(params.titleId));
		return { session };
	},
});

function RouteComponent() {
	const params = Route.useParams();
	const { session } = Route.useLoaderData();
	const titleQuery = useQuery(titleQueryOptions(params.titleId));
	const assessmentsQuery = useQuery(assessemntsQueryOptions(params.titleId));

	const [showPaywall, setShowPaywall] = useState(false);

	const progressMax = (assessmentsQuery.data?.length ?? 0) * 100;
	const progressValue = (assessmentsQuery.data ?? [])
		.map((a) => (a.score ? +a.score : 0))
		.reduce((a, b) => a + b, 0);

	const [selectedChapterId, setSelectedChapterId] = useState<number>(-1);
	const [chapterRect, setChapterRect] = useState<DOMRect | null>(null);
	const handleSelectChapter = (chapterId: number) => {
		setSelectedChapterId(chapterId);
		const el = document.getElementById(`chapter-${chapterId}`);
		if (!el) return;
		setChapterRect(el.getBoundingClientRect());
	};

	if (!session) return null;

	return (
		<Layout>
			<h1 className="text-2xl">{titleQuery.data?.name} Progress</h1>
			<p>
				Each chapter starts with a question for you to show what you know. We'll
				create lessons to round out your knowledge.
			</p>

			<div className="flex flex-wrap gap-7 isolate">
				<Folder
					className="z-10"
					viewTransitionName="folder"
					colorClassName="fill-[#F0FFD1]"
					label={titleQuery.data?.name}
				/>
				{assessmentsQuery.data?.map((chapter, index) => (
					<Dialog.Root
						key={chapter.id}
						onOpenChange={(open) => {
							if (!open) {
								setSelectedChapterId(-1);
								setChapterRect(null);
							}
						}}
					>
						<Dialog.Trigger asChild>
							<button
								type="button"
								onClick={() => handleSelectChapter(chapter.id)}
								id={`chapter-${chapter.id}`}
								style={{ viewTransitionName: `chapter-${index}` }}
								className={clsx(
									"text-left w-[200px] h-[300px] px-6 py-10 bg-white rounded-[2rem] flex flex-col gap-2 relative transition-all",
									{ "opacity-0": selectedChapterId === chapter.id },
								)}
							>
								{chapter.score && (
									<div className="absolute top-1 right-1 w-11 h-11 rounded-full text-2xl bg-[#EEFFCB] flex items-center justify-center">
										{scoreToGrade(+chapter.score)}
									</div>
								)}
								<div className="text-xs">Chapter {index + 1}</div>
								<div className="font-semibold text-sm">{chapter.name}</div>
								<div className="mt-2 text-sm">{chapter.description}</div>
							</button>
						</Dialog.Trigger>
						<Dialog.Portal>
							<Dialog.Overlay className="fixed inset-0 bg-black/10 backdrop-blur" />
							<Dialog.Content>
								<AnimatePresence>
									<div className="relative">
										<motion.div
											className="bg-[#FFFD84] fixed p-3 rotate-6 w-[250px] h-[250px] z-40 flex flex-col gap-3 tracking-tight rounded-xl"
											initial={{
												top: "60%",
												left: "30%",
											}}
											animate={{
												top: "35%",
												left: `calc(50% + ${
													(window.innerHeight * 0.75 * 200) / 300 / 4
												}px)`,
											}}
										>
											<strong>To do:</strong>
											<div>Assess your knowledge</div>
											<div>Take a practice test</div>
											<div>Fix your knowledge</div>
											<div>The other thing</div>
											{chapter.hasAccess && (
												<Link
													className="absolute -bottom-5 left-0 right-0 py-1 mx-15 text-white bg-black rounded-full text-center text-xl flex gap-2 items-center justify-center"
													to={
														chapter.score
															? "/chapter/$chapterId"
															: "/assessment/$chapterId"
													}
													params={{ chapterId: chapter.id }}
												>
													Start
													<svg
														className="w-6 h-6 fill-none"
														viewBox="0 0 25 26"
													>
														<title>arrow</title>
														<path
															d="M14.1128 6.30966L20.5311 13.5381M20.5311 13.5381L13.6242 20.3011M20.5311 13.5381L4.54086 12.9797"
															stroke="white"
															strokeWidth="2"
															strokeLinecap="round"
															strokeLinejoin="round"
														/>
													</svg>
												</Link>
											)}
											{!chapter.hasAccess && (
												<Dialog.Close
													type="button"
													onClick={() => setShowPaywall(true)}
													className="absolute -bottom-5 left-0 right-0 py-1 mx-15 text-white bg-black rounded-full text-center text-xl flex gap-2 items-center justify-center"
												>
													Unlock
												</Dialog.Close>
											)}
										</motion.div>
									</div>

									{chapterRect && (
										<motion.div
											key={chapter.id}
											className="fixed bg-white pointer-events-none z-30 px-10 py-20 overflow-hidden"
											initial={{
												top: chapterRect.top,
												left: chapterRect.left,
												width: chapterRect.width,
												height: "50%",
												borderRadius: "2rem",
											}}
											animate={{
												top: "12.5%",
												left: `calc(50% - ${chapterRect.width}px)`,
												width:
													(window.innerHeight * 0.75 * chapterRect.width) /
													chapterRect.height,
												height: "75%",
												rotate: -5,
												borderRadius: "3rem",
											}}
											exit={{
												top: chapterRect.top,
												left: chapterRect.left,
												width: chapterRect.width,
												height: `${chapterRect.height / window.innerHeight}%`,
												borderRadius: "2rem",
												opacity: 0,
											}}
										>
											<div
												style={{
													width: `calc(${(window.innerHeight * 0.6 * chapterRect.width) / chapterRect.height}px - 1.25rem)`,
												}}
											>
												{chapter.score && (
													<div className="absolute top-2 right-2 w-20 h-20 rounded-full text-4xl bg-[#EEFFCB] flex items-center justify-center">
														{scoreToGrade(+chapter.score)}
													</div>
												)}
												<div className="text">Chapter {chapter.num}</div>
												<div className="font-semibold text-lg">
													{chapter.name}
												</div>
												<div className="mt-4 text">{chapter.description}</div>
											</div>
										</motion.div>
									)}
								</AnimatePresence>
							</Dialog.Content>
						</Dialog.Portal>
					</Dialog.Root>
				))}
			</div>

			<div className="my-2 p-1 inset-0 bg-gradient-to-r from-red-500 via-yellow-400 to-blue-500 rounded-full">
				<div className="p-4 flex gap-4 items-center bg-white rounded-full">
					<p>Progress: {Math.round((progressValue / progressMax) * 100)}%</p>
					<Progress.Root
						max={progressMax}
						value={progressValue}
						data-state={assessmentsQuery.isLoading ? "indeterminate" : ""}
						className="bg-gray-200 grow h-4 rounded-full overflow-hidden"
					>
						<Progress.Indicator
							className="transition-all w-full h-full bg-gradient-to-r from-red-500 via-purple-400 to-blue-500 rounded-full"
							style={{
								width: `${(progressValue / progressMax) * 100}%`,
								animation: "gradient 10s ease infinite",
								backgroundSize: "400% 400%",
							}}
						/>
					</Progress.Root>
				</div>
			</div>

			<div className="flex flex-col gap-2">
				{assessmentsQuery.data?.map((chapter) => {
					const score = chapter.score ? +chapter.score : null;
					const color = !score
						? "gray"
						: score >= 90
							? "green"
							: score >= 80
								? "blue"
								: score >= 70
									? "amber"
									: "orange";
					return (
						<div
							key={chapter.id}
							className={clsx(
								"transition-all duration-200 border-2 rounded-xl p-3 flex flex-col gap-2",
								color === "green" && "text-green-800 border-green-600",
								color === "blue" && "text-blue-800 border-blue-600",
								color === "amber" && "text-amber-800 border-amber-600",
								color === "orange" && "text-orange-800 border-orange-600",
								color === "gray" && "text-gray-600 border-gray-400",
							)}
						>
							<div className="text-xl">{chapter.name}</div>
							{chapter.score && (
								<div className="flex items-center gap-2">
									<span
										className={clsx(
											"px-2 py-0.5 rounded-full text-xs font-bold text-white",
											color === "green" && "text-green-800 bg-green-600",
											color === "blue" && "text-blue-800 bg-blue-600",
											color === "amber" && "text-amber-800 bg-amber-600",
											color === "orange" && "text-orange-800 bg-orange-600",
											color === "gray" && "text-gray-600 bg-gray-400",
										)}
									>
										Score: {chapter.score}
									</span>
									<div className="grow">
										<Progress.Root
											value={+chapter.score}
											className="bg-gray-200 h-4 rounded-full overflow-hidden"
										>
											<Progress.Indicator
												className={clsx(
													"transition-all w-full h-full",
													color === "green" && "bg-green-500",
													color === "blue" && "bg-blue-500",
													color === "amber" && "bg-amber-500",
													color === "orange" && "bg-orange-500",
													color === "gray" && "bg-gray-300",
												)}
												style={{
													transform: `translateX(-${100 - +chapter.score}%)`,
												}}
											/>
										</Progress.Root>
									</div>
								</div>
							)}
							<div className="flex justify-between pt-2">
								{chapter.score && (
									<Link
										to="/chapter/$chapterId"
										params={{ chapterId: chapter.id }}
										className={clsx(
											"text-sm font-medium text-white p-3 rounded-xl",
											color === "green" && "bg-green-700",
											color === "blue" && "bg-blue-700",
											color === "amber" && "bg-amber-700",
											color === "orange" && "bg-orange-700",
											color === "gray" && "bg-gray-500",
										)}
									>
										View chapter
									</Link>
								)}
								{!chapter.score && chapter.hasAccess && (
									<Link
										to="/assessment/$chapterId"
										params={{ chapterId: chapter.id }}
										className="text-sm font-medium text-white p-3 rounded-xl bg-gray-500"
									>
										Get started
									</Link>
								)}
								{!chapter.score && !chapter.hasAccess && (
									<button
										type="button"
										onClick={() => setShowPaywall(true)}
										className="text-sm font-medium text-white p-3 rounded-xl bg-gray-500"
									>
										Unlock
									</button>
								)}
							</div>
						</div>
					);
				})}

				<Paywall
					show={showPaywall}
					onClose={() => setShowPaywall(false)}
					titleName={titleQuery.data?.name}
				/>
			</div>
		</Layout>
	);
}
