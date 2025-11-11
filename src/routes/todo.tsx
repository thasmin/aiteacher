import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
	ClientOnly,
	createFileRoute,
	Link,
	redirect,
	useRouter,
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
		if (progress.status === "no-title")
			throw redirect({ to: "/certifications" });
		if (progress.status === "no-chapters") {
			notifyBugsnag(
				`latest title has no chapters for user id + ${session.userId}`,
			);
			throw redirect({ to: "/certifications" });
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

const ChapterReviewButton: React.FC<{
	titleSlug: string;
	chapterSlug: string;
}> = ({ titleSlug, chapterSlug }) => {
	const queryClient = useQueryClient();
	const trpc = useTRPC();
	const router = useRouter();
	const [isNavigating, setIsNavigating] = useState(false);

	const handleClick = async () => {
		setIsNavigating(true);
		try {
			// Check status and queue job if needed
			await queryClient.fetchQuery(
				trpc.chapters.checkChapterReviewStatus.queryOptions({
					titleSlug,
					chapterSlug,
				}),
			);
			// Navigate immediately - the review page will handle loading
			router.navigate({
				to: "/certification/$titleSlug/chapter/$chapterSlug/review",
				params: { titleSlug, chapterSlug },
			});
		} catch (error) {
			console.error("Error checking chapter review status:", error);
			setIsNavigating(false);
		}
	};

	return (
		<button
			type="button"
			onClick={handleClick}
			disabled={isNavigating}
			className="border-golden border-2 text-golden rounded-3xl p-2 text-sm font-semibold mx-1 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1"
		>
			{isNavigating ? (
				<>
					<svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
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
					Loading...
				</>
			) : (
				"Chapter Review"
			)}
		</button>
	);
};

interface TodoChapterProps {
	status: "completed" | "in-progress" | "not-started" | "next-up";
	nextLoId?: number;
	titleSlug: string;
	chapter: {
		id: number;
		num: number;
		name: string;
		slug: string;
		los: {
			id: number;
			name: string;
			slug: string;
			completedAt: Date | null;
			knowledgeGap: string | null;
		}[];
		hasLoIncorrectAnswers: boolean;
		hasChapterReviews: boolean;
		mostRecentReviewIncorrectCount: number;
	};
}
const TodoChapter: React.FC<TodoChapterProps> = ({
	status,
	nextLoId,
	titleSlug,
	chapter,
}) => {
	const textClasses = {
		completed: "text-sage",
		"in-progress": "text-golden",
		"not-started": "text-gray-light",
		"next-up": "text-sky-dark",
	};

	// Determine if chapter review button should be shown
	const allLosCompleted = chapter.los.every((lo) => lo.completedAt !== null);
	const shouldShowChapterReview =
		allLosCompleted &&
		((!chapter.hasChapterReviews && chapter.hasLoIncorrectAnswers) ||
			chapter.mostRecentReviewIncorrectCount > 1);

	return (
		<>
			<div className="flex items-center gap-1">
				<PctCircle
					percentage={
						(chapter.los.filter((lo) => lo.completedAt).length /
							chapter.los.length) *
						100
					}
					radius={status === "next-up" ? 20 : 12}
					strokeWidth={status === "next-up" ? 4 : 2}
					className={clsx("h-10 w-10 top-0 left-0")}
					text={chapter.num}
				/>
				<div className="grow flex items-center gap-5">
					<div className="font-semibold">{chapter.name}</div>
					<div className={clsx("text-xs", textClasses[status])}>
						{status.replaceAll("-", " ")}
					</div>
				</div>
				{status === "completed" && (
					<>
						{shouldShowChapterReview && (
							<ChapterReviewButton
								titleSlug={titleSlug}
								chapterSlug={chapter.slug}
							/>
						)}
						<Link
							to="/certification/$titleSlug/chapter/$chapterSlug/flashcards"
							params={{
								titleSlug,
								chapterSlug: chapter.slug,
							}}
							className="border-sage border-2 text-sage rounded-3xl p-2 text-sm font-semibold mx-1"
						>
							Flashcards
						</Link>
					</>
				)}
				{status === "next-up" && (
					<Link
						className="mx-3 bg-sky-dark text-white rounded-3xl font-bold p-2.5"
						to="/certification/$titleSlug/chapter/$chapterSlug/lesson/$loSlug"
						params={{
							titleSlug,
							chapterSlug: chapter.slug,
							loSlug:
								chapter.los.find((lo) => lo.id === nextLoId)?.slug ??
								chapter.los[0].slug,
						}}
					>
						Study
					</Link>
				)}
				{status === "in-progress" && (
					<Link
						className="mx-2 bg-golden rounded-full p-2 text-sm font-semibold"
						to="/certification/$titleSlug/chapter/$chapterSlug/lesson/$loSlug"
						params={{
							titleSlug,
							chapterSlug: chapter.slug,
							loSlug:
								chapter.los.find((lo) => !lo.completedAt)?.slug ??
								chapter.los[0].slug,
						}}
					>
						Study
					</Link>
				)}
				{status === "not-started" && (
					<Link
						className="mx-2 border-gray-dark border-2 text-gray-dark bg-white rounded-full p-2 text-sm font-semibold"
						to="/certification/$titleSlug/chapter/$chapterSlug/lesson/$loSlug"
						params={{
							titleSlug,
							chapterSlug: chapter.slug,
							loSlug: chapter.los[0].slug,
						}}
					>
						Start
					</Link>
				)}
			</div>

			{(status === "next-up" || status === "in-progress") && (
				<div className="mt-2 mx-3 flex flex-col gap-2">
					<div className="text-black text-center">Learning Objectives</div>
					<ol className="flex flex-col gap-2">
						{chapter.los.map((lo) => (
							<li
								key={lo.id}
								className={clsx(
									"flex flex-col gap-1 pl-2 justify-between font-light",
									lo.id === nextLoId
										? "bg-sky-dark/15 rounded-3xl shadow-inner px-1 py-2"
										: "text-sky-dark px-1",
								)}
							>
								<div className="flex items-center justify-between">
									{lo.name}
									<Link
										className={clsx(
											"text-xs p-2 rounded-full text-sky-dark bg-white border-sky-dark border-2 font-semibold",
										)}
										to="/certification/$titleSlug/chapter/$chapterSlug/lesson/$loSlug"
										params={{
											titleSlug,
											chapterSlug: chapter.slug,
											loSlug: lo.slug,
										}}
									>
										{lo.completedAt ? "Review" : "Study"}
									</Link>
								</div>
								{lo.knowledgeGap && !lo.completedAt && (
									<div className="mt-1 ml-2">
										<div className="font-medium text-yellow-800 text-xs mb-1">
											Knowledge Gap:
										</div>
										<div className="prose-xs text-gray-600">
											{lo.knowledgeGap}
										</div>
									</div>
								)}
							</li>
						))}
					</ol>
				</div>
			)}
		</>
	);
};

function RouteComponent() {
	const { progress } = Route.useLoaderData();
	const [showPaywall, setShowPaywall] = useState(false);
	const [showGoalsDialog, setShowGoalsDialog] = useState(false);

	const trpc = useTRPC();
	const { data: goalData } = useQuery(
		trpc.goals.getGoal.queryOptions({ titleId: progress.title.id }),
	);
	const { data: historyQueryData } = useQuery(
		trpc.session.getHistory.queryOptions({ titleId: progress.title.id }),
	);

	type Status = "completed" | "in-progress" | "not-started" | "next-up";
	const statuses: Status[] = progress.chapters.map((chapter) => {
		return chapter.los.every((lo) => lo.completedAt)
			? "completed"
			: chapter.los.some((lo) => lo.completedAt)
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
			(lo) => !lo.completedAt,
		)?.id;
	}
	const borderClasses = {
		completed: "border border-sage",
		"in-progress": "border border-golden",
		"not-started": "border border-gray-light",
		"next-up": "border-2 border-sky-dark shadow-lg",
	};

	const targetDate = goalData?.targetDate
		? new Date(goalData.targetDate)
		: null;
	const history = historyQueryData || [];
	const historyData: { x: Date; y: number }[] = history.map((h) => ({
		x: dayjs(h.date).add(12, "hours").toDate(),
		y: +h.completedLOs,
	}));
	if (history.length === 0) {
		const today = new Date();
		today.setHours(0, 0, 0, 0);
		historyData.push({ x: today, y: 0 });
	}
	if (
		goalData?.targetDate &&
		dayjs(goalData.targetDate).isAfter(dayjs(historyData.at(-1)?.x))
	) {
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
			total + chapter.los.filter((lo) => !lo.completedAt).length,
		0,
	);

	return (
		<Layout title="Your To-Do List">
			<Paywall
				show={showPaywall}
				onClose={() => setShowPaywall(false)}
				title={progress.title}
			/>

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
							className="text-sm text-sky-dark border-2 border-sky-dark rounded-full px-4 py-2 font-semibold"
							onClick={() => setShowGoalsDialog(true)}
						>
							Set Goals
						</button>
					</div>

					<ClientOnly
						fallback={
							<div className="w-full h-[180px] flex items-center justify-center">
								<svg
									className="animate-spin h-8 w-8 text-sky-dark"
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
										statuses[index] === "completed" && "bg-sage/5",
									)}
								>
									<TodoChapter
										status={statuses[index]}
										titleSlug={progress.title.slug}
										chapter={chapter}
										nextLoId={nextLoId}
									/>
								</li>
								<div className="h-0.5 bg-gray-light my-0.5" />
							</Fragment>
						))}
					</ol>
				</div>
			</div>
		</Layout>
	);
}
