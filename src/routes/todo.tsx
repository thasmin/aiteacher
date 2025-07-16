import { useQuery } from "@tanstack/react-query";
import {
	ClientOnly,
	createFileRoute,
	Link,
	redirect,
} from "@tanstack/react-router";
import clsx from "clsx";
import dayjs from "dayjs";
import React, { Fragment, useState } from "react";
import { notifyBugsnag } from "../../postgres/utils";
import GoalsDialog from "../components/GoalsDialog";
import Layout from "../components/Layout";
import LoadingModal from "../components/LoadingModal";
import Paywall from "../components/Paywall";
import { useTRPC } from "../trpc/react";

const CalendarLineChart = React.lazy(
	() => import("../components/CalendarLineChart"),
);

export const Route = createFileRoute("/todo")({
	component: RouteComponent,
	loader: async ({ context: { session, queryClient, trpc } }) => {
		if (!session) throw redirect({ to: "/login" });

		const progress = await queryClient.fetchQuery(
			trpc.session.getProgress.queryOptions(),
		);
		if (progress.status === "no-session") throw redirect({ to: "/login" });
		if (progress.status === "no-title") throw redirect({ to: "/titles" });
		if (progress.status === "no-chapters") {
			notifyBugsnag(
				`latest title has no chapters for user id + ${session.userId}`,
			);
			throw redirect({ to: "/titles" });
		}

		await Promise.all([
			queryClient.ensureQueryData(
				trpc.goals.getGoal.queryOptions({ titleId: progress.title.id }),
			),
			queryClient.ensureQueryData(
				trpc.session.getHistory.queryOptions({ titleId: progress.title.id }),
			),
		]);

		return { progress };
	},
});

interface PctCircleProps {
	strokeWidth?: number;
	radius?: number;
	percentage: number;
	className?: string;
	text: number;
}
const PctCircle: React.FC<PctCircleProps> = ({
	strokeWidth = 4,
	radius = 20,
	percentage,
	className,
	text,
}) => {
	const pad = strokeWidth / 2;
	const C = 2 * Math.PI * radius;
	const dashArray = `${(percentage / 100) * C} ${C}`;
	const rotate = `rotate(-90 ${radius} ${radius})`;

	return (
		<svg
			className={className}
			stroke="currentColor"
			fill="none"
			viewBox={`${-pad} ${-pad} ${radius * 2 + pad + 1} ${radius * 2 + pad + 1}`}
			style={{ width: radius * 2, height: radius * 2 }}
			overflow="visible"
		>
			<circle
				cx={radius}
				cy={radius}
				r={radius}
				fill="none"
				stroke="#eee"
				strokeWidth={strokeWidth}
			/>
			<circle
				cx={radius}
				cy={radius}
				r={radius}
				strokeWidth={strokeWidth}
				strokeDasharray={dashArray}
				transform={rotate}
			/>
			<text
				x={radius}
				y={radius + 1}
				fontSize={radius * 0.8}
				textAnchor="middle"
				dominantBaseline="middle"
				fill="black"
			>
				{text}
			</text>
		</svg>
	);
};

function RouteComponent() {
	const { progress } = Route.useLoaderData();
	const [showPaywall, setShowPaywall] = useState(false);
	const [showGoalsDialog, setShowGoalsDialog] = useState(false);

	const trpc = useTRPC();
	const { data: goalData } = useQuery({
		...trpc.goals.getGoal.queryOptions({ titleId: progress.title.id }),
	});
	const { data: historyQueryData } = useQuery({
		...trpc.session.getHistory.queryOptions({ titleId: progress.title.id }),
	});

	type Status = "completed" | "in-progress" | "not-started" | "next-up";
	const statuses: Status[] = progress.chapters.map((chapter) => {
		return chapter.los.every((lo) => lo.score >= 90)
			? "completed"
			: chapter.los.some((lo) => lo.score > 0)
				? "in-progress"
				: "not-started";
	});
	const firstNotComplete = statuses.findIndex(
		(status) => status !== "completed",
	);
	let nextLoId: number | undefined;
	if (statuses[firstNotComplete]) {
		statuses[firstNotComplete] = "next-up";
		nextLoId = progress.chapters[firstNotComplete].los.find(
			(lo) => lo.score < 90,
		)?.id;
	}
	const textClasses = {
		completed: "text-[#74A12E]",
		"in-progress": "text-[#FFB30F]",
		"not-started": "text-[#CED4DA]",
		"next-up": "text-[#5599B4]",
	};
	const borderClasses = {
		completed: "border border-[#74A12E]",
		"in-progress": "border border-[#FFB30F]",
		"not-started": "border border-[#CED4DA]",
		"next-up": "border-2 border-[#5599B4] shadow-lg",
	};

	const targetDate = goalData?.targetDate
		? new Date(goalData.targetDate)
		: null;
	const history = historyQueryData || [];
	const historyData: { x: Date; y: number }[] = history.map((h) => ({
		x: dayjs(h.date).add(12, "hours").toDate(),
		y: h.evals,
	}));
	if (history.length === 0) {
		const today = new Date();
		today.setHours(0, 0, 0, 0);
		historyData.push({ x: today, y: 0 });
	}
	if (goalData?.targetDate) {
		const target = new Date(goalData.targetDate);
		target.setHours(0, 0, 0, 0);
		historyData.push({ x: target, y: historyData.at(-1)?.y ?? 0 });
	}

	const totalLOs = progress.chapters.reduce(
		(total, chapter) => total + chapter.los.length,
		0,
	);
	const remainingLOs = progress.chapters.reduce(
		(total, chapter) =>
			total + chapter.los.filter((lo) => lo.score < 90).length,
		0,
	);

	return (
		<Layout title="Your To-Do List">
			<Paywall show={showPaywall} onClose={() => setShowPaywall(false)} />

			<GoalsDialog
				show={showGoalsDialog}
				onClose={() => setShowGoalsDialog(false)}
				remainingLOs={remainingLOs}
				titleId={progress.title.id}
			/>

			<LoadingModal show={false} />

			<h2 className="text-center text-xl font-bold mb-4">
				{progress.title.name}
			</h2>

			<div className="max-w-3xl mx-auto">
				<div className="rounded-3xl bg-white p-6 mb-6 shadow-md">
					<div className="mb-4 flex items-center justify-between" id="top-card">
						<h1 className="text-2xl font-bold">Your Calendar</h1>
						<button
							type="button"
							className="text-sm text-[#5599B4] border-2 border-[#5599B4] rounded-full px-4 py-2 font-semibold"
							onClick={() => setShowGoalsDialog(true)}
						>
							Set Goals
						</button>
					</div>

					<ClientOnly
						fallback={
							<div className="w-full h-[180px] flex items-center justify-center">
								<svg
									className="animate-spin h-8 w-8 text-[#5599B4]"
									fill="none"
									viewBox="0 0 24 24"
								>
									<circle
										className="opacity-25"
										cx="12"
										cy="12"
										r="10"
										stroke="currentColor"
										strokeWidth="4"
									/>
									<path
										className="opacity-75"
										fill="currentColor"
										d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
									/>
								</svg>
							</div>
						}
					>
						<CalendarLineChart
							historyData={historyData}
							totalLOs={totalLOs}
							targetDate={targetDate}
						/>
					</ClientOnly>

					<h1 className="text-2xl font-bold mb-4">To-Do List</h1>
					<ol className="flex flex-col gap-2">
						{progress.chapters.map((chapter, index) => (
							<Fragment key={chapter.id}>
								<li
									className={clsx(
										"px-2 rounded-2xl",
										borderClasses[statuses[index]],
										statuses[index] !== "next-up" && "mx-2 opacity-80",
										statuses[index] === "next-up" ? "py-2" : "py-0.5",
										statuses[index] === "completed" && "bg-[#74A12E]/5",
									)}
								>
									<div className="flex items-center gap-1">
										<PctCircle
											percentage={
												(chapter.los.filter((lo) => lo.score > 90).length /
													chapter.los.length) *
												100
											}
											radius={statuses[index] === "next-up" ? 20 : 12}
											strokeWidth={statuses[index] === "next-up" ? 4 : 2}
											className={clsx("h-10 w-10 top-0 left-0")}
											text={chapter.num}
										/>
										<div className="grow flex items-center gap-5">
											<div className="font-semibold">{chapter.name}</div>
											<div
												className={clsx(
													"text-xs",
													textClasses[statuses[index]],
												)}
											>
												{statuses[index].replaceAll("-", " ")}
											</div>
										</div>
										{statuses[index] === "completed" && (
											<Link
												to="/title/$titleSlug/chapter/$chapterSlug/flashcards"
												params={{
													titleSlug: progress.title.slug,
													chapterSlug: chapter.slug,
												}}
												className="border-[#74A12E] border-2 text-[#74A12E] rounded-3xl p-2 text-sm font-semibold mx-1"
											>
												Review
											</Link>
										)}
										{statuses[index] === "next-up" && chapter.hasAssessment && (
											<Link
												className="mx-3 bg-[#5599B4] text-white rounded-3xl font-bold p-2.5"
												to="/title/$titleSlug/chapter/$chapterSlug/lesson/$loSlug"
												params={{
													titleSlug: progress.title.slug,
													chapterSlug: chapter.slug,
													loSlug:
														chapter.los.find((lo) => lo.id === nextLoId)
															?.slug ?? chapter.los[0].slug,
												}}
											>
												Study
											</Link>
										)}
										{statuses[index] === "next-up" &&
											!chapter.hasAssessment && (
												<Link
													className="mx-3 bg-[#5599B4] text-white rounded-3xl font-bold p-2.5"
													to="/title/$titleSlug/chapter/$chapterSlug"
													params={{
														titleSlug: progress.title.slug,
														chapterSlug: chapter.slug,
													}}
												>
													Study
												</Link>
											)}
										{statuses[index] === "in-progress" && (
											<Link
												className="mx-2 bg-[#FFB30F] rounded-full p-2 text-sm font-semibold"
												to="/title/$titleSlug/chapter/$chapterSlug/lesson/$loSlug"
												params={{
													titleSlug: progress.title.slug,
													chapterSlug: chapter.slug,
													loSlug:
														chapter.los.find((lo) => lo.score < 90)?.slug ??
														chapter.los[0].slug,
												}}
											>
												Study
											</Link>
										)}
										{statuses[index] === "not-started" && (
											<Link
												className="mx-2 border-[#6C757D] border-2 text-[#6C757D] bg-white rounded-full p-2 text-sm font-semibold"
												to="/title/$titleSlug/chapter/$chapterSlug"
												params={{
													titleSlug: progress.title.slug,
													chapterSlug: chapter.slug,
												}}
											>
												Start
											</Link>
										)}
									</div>

									{(statuses[index] === "next-up" ||
										statuses[index] === "in-progress") &&
										chapter.hasAssessment && (
											<div className="mt-2 mx-3 flex flex-col gap-2">
												<div className="text-black text-center">
													Learning Objectives
												</div>
												<ol className="flex flex-col gap-2">
													{chapter.los.map((lo) => (
														<li
															key={lo.id}
															className={clsx(
																"flex items-center gap-1 pl-2 justify-between font-light",
																lo.id === nextLoId && "p-1",
																lo.id === nextLoId
																	? "bg-[#5599B4]/15 rounded-full shadow-inner"
																	: "text-[#5599B4] px-1",
															)}
														>
															{lo.name}
															<Link
																className={clsx(
																	"text-xs p-2 rounded-full text-[#5599B4] bg-white border-[#5599B4] border-2 font-semibold",
																)}
																to="/title/$titleSlug/chapter/$chapterSlug/lesson/$loSlug"
																params={{
																	titleSlug: progress.title.slug,
																	chapterSlug: chapter.slug,
																	loSlug: lo.slug,
																}}
															>
																{lo.score >= 90 ? "Review" : "Study"}
															</Link>
														</li>
													))}
												</ol>
											</div>
										)}
								</li>
								<div className="h-0.5 bg-[#F0F0F0] my-0.5" />
							</Fragment>
						))}
					</ol>
				</div>
			</div>
		</Layout>
	);
}
