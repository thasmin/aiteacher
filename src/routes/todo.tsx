import { useQuery } from "@tanstack/react-query";
import {
	ClientOnly,
	createFileRoute,
	Link,
	redirect,
} from "@tanstack/react-router";
import clsx from "clsx";
import dayjs from "dayjs";
import React, { useState } from "react";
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

// Progress ring component
interface ProgressRingProps {
	progress: number;
	size?: number;
	strokeWidth?: number;
	className?: string;
	children?: React.ReactNode;
}

const ProgressRing: React.FC<ProgressRingProps> = ({
	progress,
	size = 48,
	strokeWidth = 4,
	className,
	children,
}) => {
	const radius = (size - strokeWidth) / 2;
	const circumference = 2 * Math.PI * radius;
	const offset = circumference - (progress / 100) * circumference;

	return (
		<div className={clsx("relative inline-flex", className)}>
			<svg width={size} height={size} className="-rotate-90">
				<circle
					cx={size / 2}
					cy={size / 2}
					r={radius}
					fill="none"
					stroke="currentColor"
					strokeWidth={strokeWidth}
					className="text-gray-100"
				/>
				<circle
					cx={size / 2}
					cy={size / 2}
					r={radius}
					fill="none"
					stroke="currentColor"
					strokeWidth={strokeWidth}
					strokeDasharray={circumference}
					strokeDashoffset={offset}
					strokeLinecap="round"
					className="text-sky-dark transition-all duration-500"
				/>
			</svg>
			<div className="absolute inset-0 flex items-center justify-center">
				{children}
			</div>
		</div>
	);
};

// Check icon for completed items
const CheckIcon = ({ className }: { className?: string }) => (
	<svg
		className={clsx("w-5 h-5", className)}
		fill="none"
		viewBox="0 0 24 24"
		stroke="currentColor"
	>
		<path
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth={2}
			d="M5 13l4 4L19 7"
		/>
	</svg>
);

// Chapter status type
type ChapterStatus = "completed" | "in-progress" | "not-started" | "next-up";

interface TodoChapterProps {
	status: ChapterStatus;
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
	};
	isExpanded: boolean;
	onToggle: () => void;
}

const TodoChapter: React.FC<TodoChapterProps> = ({
	status,
	nextLoId,
	titleSlug,
	chapter,
	isExpanded,
	onToggle,
}) => {
	const completedCount = chapter.los.filter((lo) => lo.completedAt).length;
	const totalCount = chapter.los.length;
	const progressPercent =
		totalCount > 0 ? (completedCount / totalCount) * 100 : 0;

	const statusConfig = {
		completed: {
			badge: "Complete",
			badgeClass: "bg-sage/20 text-sage-dark",
			ringColor: "text-sage",
		},
		"in-progress": {
			badge: "In Progress",
			badgeClass: "bg-golden/20 text-amber-700",
			ringColor: "text-golden",
		},
		"not-started": {
			badge: "Not Started",
			badgeClass: "bg-gray-100 text-gray-500",
			ringColor: "text-gray-300",
		},
		"next-up": {
			badge: "Up Next",
			badgeClass: "bg-sky-dark/10 text-sky-dark",
			ringColor: "text-sky-dark",
		},
	};

	const config = statusConfig[status];
	const showDetails = isExpanded || status === "next-up";

	return (
		<div
			data-testid={`todo-chapter-${chapter.num}`}
			className={clsx(
				"rounded-2xl transition-all duration-300",
				status === "next-up"
					? "bg-gradient-to-br from-sky-50 to-white border-2 border-sky-dark/30 shadow-lg"
					: status === "completed"
						? "bg-sage/5 border border-sage/30"
						: status === "in-progress"
							? "bg-golden/5 border border-golden/30"
							: "bg-gray-50 border border-gray-200",
			)}
		>
			{/* Chapter Header */}
			<button
				type="button"
				onClick={onToggle}
				className="w-full p-4 flex items-center gap-4"
			>
				<ProgressRing
					progress={progressPercent}
					size={status === "next-up" ? 56 : 48}
					strokeWidth={status === "next-up" ? 5 : 4}
					className={config.ringColor}
				>
					<span
						className={clsx(
							"font-bold",
							status === "next-up" ? "text-lg" : "text-base",
							status === "completed" ? "text-sage-dark" : "text-gray-700",
						)}
					>
						{chapter.num}
					</span>
				</ProgressRing>

				<div className="flex-1 text-left">
					<div className="flex items-center gap-2 flex-wrap">
						<h3
							className={clsx(
								"font-semibold",
								status === "next-up" ? "text-lg" : "text-base",
							)}
						>
							{chapter.name}
						</h3>
						<span
							data-testid={`todo-status-${status}`}
							className={clsx(
								"text-xs px-2 py-0.5 rounded-full font-medium",
								config.badgeClass,
							)}
						>
							{config.badge}
						</span>
					</div>
					<p className="text-sm text-gray-500 mt-0.5">
						{completedCount} of {totalCount} lessons complete
					</p>
				</div>

				{/* Action Button */}
				{status === "completed" ? (
					<Link
						to="/certification/$titleSlug/chapter/$chapterSlug/flashcards"
						params={{ titleSlug, chapterSlug: chapter.slug }}
						onClick={(e) => e.stopPropagation()}
						className="px-4 py-2 bg-sage/20 text-sage-dark rounded-xl text-sm font-medium hover:bg-sage/30 transition-colors"
					>
						Review
					</Link>
				) : status === "next-up" ? (
					<Link
						to="/certification/$titleSlug/chapter/$chapterSlug/lesson/$loSlug"
						params={{
							titleSlug,
							chapterSlug: chapter.slug,
							loSlug:
								chapter.los.find((lo) => lo.id === nextLoId)?.slug ??
								chapter.los[0]?.slug ??
								"",
						}}
						onClick={(e) => e.stopPropagation()}
						className="px-5 py-2.5 bg-sky-dark text-white rounded-xl font-semibold hover:bg-sky-dark/90 transition-colors shadow-md"
					>
						Start Learning
					</Link>
				) : status === "in-progress" ? (
					<Link
						to="/certification/$titleSlug/chapter/$chapterSlug/lesson/$loSlug"
						params={{
							titleSlug,
							chapterSlug: chapter.slug,
							loSlug:
								chapter.los.find((lo) => !lo.completedAt)?.slug ??
								chapter.los[0]?.slug ??
								"",
						}}
						onClick={(e) => e.stopPropagation()}
						className="px-4 py-2 bg-golden text-amber-900 rounded-xl text-sm font-medium hover:bg-golden/80 transition-colors"
					>
						Continue
					</Link>
				) : (
					<svg
						className={clsx(
							"w-5 h-5 text-gray-400 transition-transform",
							showDetails && "rotate-180",
						)}
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
					>
						<path
							strokeLinecap="round"
							strokeLinejoin="round"
							strokeWidth={2}
							d="M19 9l-7 7-7-7"
						/>
					</svg>
				)}
			</button>

			{/* Expanded LO List */}
			{showDetails && chapter.los.length > 0 && (
				<div className="px-4 pb-4">
					<div className="border-t border-gray-200/50 pt-3 mt-1">
						<div className="space-y-2">
							{chapter.los.map((lo) => {
								const isNext = lo.id === nextLoId;
								const isComplete = !!lo.completedAt;

								return (
									<Link
										key={lo.id}
										to="/certification/$titleSlug/chapter/$chapterSlug/lesson/$loSlug"
										params={{
											titleSlug,
											chapterSlug: chapter.slug,
											loSlug: lo.slug,
										}}
										className={clsx(
											"flex items-center gap-3 p-3 rounded-xl transition-all",
											isNext
												? "bg-sky-dark/10 border border-sky-dark/20"
												: isComplete
													? "bg-white/60 hover:bg-white"
													: "bg-white/40 hover:bg-white/80",
										)}
									>
										<div
											className={clsx(
												"w-7 h-7 rounded-full flex items-center justify-center text-sm font-medium shrink-0",
												isComplete
													? "bg-sage text-white"
													: isNext
														? "bg-sky-dark text-white"
														: "bg-gray-200 text-gray-600",
											)}
										>
											{isComplete ? <CheckIcon className="w-4 h-4" /> : null}
										</div>

										<span
											className={clsx(
												"flex-1 text-sm",
												isComplete && "text-gray-600",
												isNext && "font-medium text-sky-dark",
											)}
										>
											{lo.name}
										</span>

										<span
											className={clsx(
												"text-xs px-2 py-1 rounded-lg font-medium shrink-0",
												isComplete
													? "text-sage-dark"
													: isNext
														? "bg-sky-dark text-white"
														: "bg-sky-dark text-white",
											)}
										>
											{isComplete ? "Done" : isNext ? "Start" : "Start"}
										</span>
									</Link>
								);
							})}
						</div>
					</div>
				</div>
			)}
		</div>
	);
};

function RouteComponent() {
	const { progress } = Route.useLoaderData();
	const [showPaywall, setShowPaywall] = useState(false);
	const [showGoalsDialog, setShowGoalsDialog] = useState(false);
	const [expandedChapters, setExpandedChapters] = useState<Set<number>>(
		new Set(),
	);

	const trpc = useTRPC();
	const { data: goalData } = useQuery(
		trpc.goals.getGoal.queryOptions({ titleId: progress.title.id }),
	);
	const { data: historyQueryData } = useQuery(
		trpc.session.getHistory.queryOptions({ titleId: progress.title.id }),
	);

	// Compute chapter statuses
	const chapterStatuses: ChapterStatus[] = progress.chapters.map((chapter) => {
		if (chapter.los.length === 0) return "not-started";
		return chapter.los.every((lo) => lo.completedAt)
			? "completed"
			: chapter.los.some((lo) => lo.completedAt)
				? "in-progress"
				: "not-started";
	});

	// Find the next chapter to work on
	// Chapter 0 should only be recommended if no LOs have been completed yet.
	// If any LO has been done and chapter 0 wasn't done first, skip chapter 0.
	const anyLoCompleted = progress.chapters.some((chapter) =>
		chapter.los.some((lo) => lo.completedAt),
	);
	const firstNotComplete = chapterStatuses.findIndex((status, index) => {
		if (status === "completed") return false;
		const chapter = progress.chapters[index];
		// Skip chapter 0 if any LO has been completed and chapter 0 is not started
		if (chapter.num === 0 && anyLoCompleted && status === "not-started") {
			return false;
		}
		return true;
	});
	let nextLoId: number | undefined;
	if (firstNotComplete !== -1 && chapterStatuses[firstNotComplete]) {
		chapterStatuses[firstNotComplete] = "next-up";
		nextLoId = progress.chapters[firstNotComplete].los.find(
			(lo) => !lo.completedAt,
		)?.id;
	}

	const toggleChapter = (chapterId: number) => {
		setExpandedChapters((prev) => {
			const next = new Set(prev);
			if (next.has(chapterId)) {
				next.delete(chapterId);
			} else {
				next.add(chapterId);
			}
			return next;
		});
	};

	// Calculate stats
	const totalLOs = progress.chapters.reduce(
		(total, chapter) => total + chapter.los.length,
		0,
	);
	const completedLOs = progress.chapters.reduce(
		(total, chapter) =>
			total + chapter.los.filter((lo) => lo.completedAt).length,
		0,
	);
	const remainingLOs = totalLOs - completedLOs;
	const overallProgress = totalLOs > 0 ? (completedLOs / totalLOs) * 100 : 0;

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

	return (
		<Layout title="Your Learning Journey">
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

			<div className="max-w-3xl mx-auto space-y-6">
				{/* Header Card with Title and Stats */}
				<div className="bg-white rounded-3xl shadow-md overflow-hidden">
					<div className="bg-gradient-to-r from-sky-dark to-sky p-6 text-white">
						<h1 className="text-xl font-bold mb-1">{progress.title.name}</h1>
					</div>

					<div data-testid="todo-stats" className="p-6">
						<div className="flex items-center justify-between mb-4">
							<div>
								<p className="text-sm text-gray-500">Overall Progress</p>
								<p className="text-2xl font-bold text-gray-900">
									{completedLOs} / {totalLOs}{" "}
									<span className="text-sm font-normal text-gray-500">
										lessons
									</span>
								</p>
							</div>
							<ProgressRing
								progress={overallProgress}
								size={64}
								strokeWidth={6}
								className="text-sky-dark"
							>
								<span className="text-sm font-bold text-gray-700">
									{Math.round(overallProgress)}%
								</span>
							</ProgressRing>
						</div>

						{/* Progress Bar */}
						<div className="h-2 bg-gray-100 rounded-full overflow-hidden">
							<div
								className="h-full bg-gradient-to-r from-sky-dark to-sky transition-all duration-500 rounded-full"
								style={{ width: `${overallProgress}%` }}
							/>
						</div>
					</div>
				</div>

				{/* Calendar Card */}
				<div className="bg-white rounded-3xl p-6 shadow-md">
					<div className="mb-4 flex items-center justify-between">
						<h2 className="text-lg font-bold text-gray-900">Your Calendar</h2>
						<button
							type="button"
							className="text-sm text-sky-dark border-2 border-sky-dark rounded-full px-4 py-2 font-semibold hover:bg-sky-dark/5 transition-colors"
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
				</div>

				{/* Learning Chapters */}
				<div className="bg-white rounded-3xl p-6 shadow-md">
					<div className="mb-6">
						<h2 className="text-lg font-bold text-gray-900">Chapters</h2>
						<p className="text-sm text-gray-500">
							{chapterStatuses.filter((s) => s !== "completed").length} chapters
							to complete
						</p>
					</div>

					<div className="space-y-3">
						{progress.chapters.map((chapter, index) => (
							<TodoChapter
								key={chapter.id}
								status={chapterStatuses[index]}
								titleSlug={progress.title.slug}
								chapter={chapter}
								nextLoId={nextLoId}
								isExpanded={expandedChapters.has(chapter.id)}
								onToggle={() => toggleChapter(chapter.id)}
							/>
						))}
					</div>
				</div>
			</div>
		</Layout>
	);
}
