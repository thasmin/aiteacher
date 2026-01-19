import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import clsx from "clsx";
import { useCallback, useEffect, useState } from "react";
import * as z from "zod/v4";
import Layout from "../components/Layout";
import Paywall from "../components/Paywall";
import TitlePopupContent from "../components/TitlePopupContent";
import { useStartLearning } from "../hooks/useStartLearning";
import { useTRPC } from "../trpc/react";

// Category colors matching the homepage
const CATEGORY_GRADIENTS: Record<
	string,
	{ from: string; to: string; accent: string }
> = {
	foundational: {
		from: "#16a34a", // green-600
		to: "#22c55e", // green-500
		accent: "#22c55e",
	},
	associate: {
		from: "#2563eb", // blue-600
		to: "#3b82f6", // blue-500
		accent: "#3b82f6",
	},
	professional: {
		from: "#9333ea", // purple-600
		to: "#a855f7", // purple-500
		accent: "#a855f7",
	},
	specialty: {
		from: "#ea580c", // orange-600
		to: "#f97316", // orange-500
		accent: "#f97316",
	},
};

const DEFAULT_GRADIENT = {
	from: "#0369a1", // sky-700
	to: "#0ea5e9", // sky-500
	accent: "#0ea5e9",
};

function getCategoryFromTags(tags: string[]): string | null {
	const lowerTags = tags.map((t) => t.toLowerCase());
	if (lowerTags.some((t) => t.includes("foundational"))) return "foundational";
	if (lowerTags.some((t) => t.includes("associate"))) return "associate";
	if (lowerTags.some((t) => t.includes("professional"))) return "professional";
	if (lowerTags.some((t) => t.includes("specialty"))) return "specialty";
	return null;
}

export const Route = createFileRoute("/certification/$slug")({
	component: RouteComponent,
	validateSearch: z.object({
		chapter: z.string().optional(),
	}),
	params: z.object({ slug: z.string() }),
	loader: async ({ context: { queryClient, trpc, session }, params }) => {
		await Promise.all([
			queryClient.ensureQueryData(
				trpc.titles.bySlug.queryOptions({ slug: params.slug }),
			),
			queryClient.ensureQueryData(
				trpc.titles.assessments.queryOptions({ slug: params.slug }),
			),
		]);
		return { session };
	},
});

// Progress ring component
interface ProgressRingProps {
	progress: number;
	size?: number;
	strokeWidth?: number;
	className?: string;
	color?: string;
	children?: React.ReactNode;
}

const ProgressRing: React.FC<ProgressRingProps> = ({
	progress,
	size = 48,
	strokeWidth = 4,
	className,
	color,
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
					stroke="#f3f4f6"
					strokeWidth={strokeWidth}
				/>
				<circle
					cx={size / 2}
					cy={size / 2}
					r={radius}
					fill="none"
					stroke={color ?? "currentColor"}
					strokeWidth={strokeWidth}
					strokeDasharray={circumference}
					strokeDashoffset={offset}
					strokeLinecap="round"
					className={clsx(
						"transition-all duration-500",
						!color && "text-sky-dark",
					)}
				/>
			</svg>
			<div className="absolute inset-0 flex items-center justify-center">
				{children}
			</div>
		</div>
	);
};

// Check icon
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

// Lock icon
const LockIcon = ({ className }: { className?: string }) => (
	<svg
		className={clsx("w-4 h-4", className)}
		fill="none"
		viewBox="0 0 24 24"
		stroke="currentColor"
	>
		<path
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth={2}
			d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
		/>
	</svg>
);

interface AnonymousStartCardProps {
	slug: string;
}

function AnonymousStartCard({ slug }: AnonymousStartCardProps) {
	const trpc = useTRPC();
	const assessmentsQuery = useQuery(
		trpc.titles.assessments.queryOptions({ slug }),
	);

	const { email, setEmail, isStarting, handleStartLearning } = useStartLearning(
		{
			titleSlug: slug,
			chapters: assessmentsQuery.data,
		},
	);

	return (
		<div className="bg-white rounded-3xl shadow-md overflow-hidden">
			<div
				className="p-5"
				style={{
					background: "linear-gradient(to bottom right, #ea580c, #f97316)",
				}}
			>
				<h3 className="font-bold text-lg text-white">Get Started Free</h3>
				<p className="text-sm text-white/80 mt-1">
					Jump right in, no credit card required
				</p>
			</div>
			<div className="p-6 flex flex-col items-center text-center">
				<Dialog.Root>
					<Dialog.Trigger
						disabled={isStarting}
						className="w-full px-6 py-3 bg-sky-dark text-white rounded-xl font-semibold hover:bg-sky-dark/90 transition-all disabled:opacity-50"
					>
						{isStarting ? "Starting..." : "Start Learning"}
					</Dialog.Trigger>
					<Dialog.Portal>
						<Dialog.Overlay className="fixed inset-0 bg-black/10 backdrop-blur" />
						<Dialog.Content className="fixed inset-0 flex items-center justify-center">
							<div className="bg-white rounded-3xl shadow-lg border border-gray-200 p-6 mx-4 max-w-sm w-full relative">
								<Dialog.Close className="absolute top-4 right-4 text-gray-400 hover:text-gray-600">
									<svg
										className="h-5 w-5"
										viewBox="0 0 24 24"
										fill="none"
										stroke="currentColor"
										strokeWidth={2}
									>
										<path
											strokeLinecap="round"
											strokeLinejoin="round"
											d="M6 18L18 6M6 6l12 12"
										/>
									</svg>
								</Dialog.Close>
								<Dialog.Title className="font-bold text-lg text-gray-900">
									Enter your email to get started
								</Dialog.Title>
								<Dialog.Description className="text-sm text-gray-500 mt-1">
									We'll use this to track your progress.
								</Dialog.Description>
								<input
									type="email"
									placeholder="Enter your email"
									className="mt-4 w-full px-4 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-dark/20 focus:border-sky-dark"
									value={email}
									onChange={(e) => setEmail(e.target.value)}
									required
									pattern="^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$"
									onKeyDown={(e) => {
										if (e.key === "Enter") handleStartLearning();
									}}
								/>
								<button
									type="button"
									onClick={handleStartLearning}
									disabled={isStarting || !email}
									className="mt-4 w-full px-6 py-3 bg-sky-dark text-white rounded-xl font-semibold hover:bg-sky-dark/90 transition-all disabled:opacity-50"
								>
									{isStarting ? "Starting..." : "Start Learning"}
								</button>
							</div>
						</Dialog.Content>
					</Dialog.Portal>
				</Dialog.Root>
			</div>
		</div>
	);
}

interface NextActionCardProps {
	slug: string;
}

function NextActionCard({ slug }: NextActionCardProps) {
	const navigate = useNavigate();
	const trpc = useTRPC();
	const progressQuery = useQuery(trpc.titles.progress.queryOptions({ slug }));

	const assessmentsQuery = useQuery(
		trpc.titles.assessments.queryOptions({ slug }),
	);

	const getNextAction = useCallback(() => {
		if (!progressQuery.data) return null;

		switch (progressQuery.data.status) {
			case "suggest-lo":
				return {
					type: "learning-objective" as const,
					chapterSlug: progressQuery.data.chapterSlug,
					chapterName: progressQuery.data.chapterName,
					chapterNum: progressQuery.data.chapterNum,
					loSlug: progressQuery.data.loSlug,
					loName: progressQuery.data.loName,
					message: `Learn about "${progressQuery.data.loName}"`,
				};
			case "all-done":
				return {
					type: "complete" as const,
					message: "Congratulations! You've completed all chapters.",
				};
			default:
				return null;
		}
	}, [progressQuery.data]);

	const chapter1 = assessmentsQuery.data?.find((c) => c.num === 1);
	const nextAction = getNextAction();
	if (!nextAction) return null;

	return (
		<div className="bg-white rounded-3xl shadow-md overflow-hidden">
			<div
				className={clsx(
					"p-5",
					nextAction.type === "complete"
						? "bg-gradient-to-r from-sage to-sage-dark"
						: "bg-gradient-to-r from-sky-dark to-sky",
				)}
			>
				<h3 className="font-bold text-lg text-white">
					{nextAction.type === "complete" ? "All Done!" : "Next Steps"}
				</h3>
			</div>
			<div className="p-6">
				<p className="text-sm text-gray-700 mb-2">{nextAction.message}</p>
				{nextAction.type === "learning-objective" && (
					<>
						<p className="text-xs text-gray-500 mb-4">
							from {nextAction.chapterName}
						</p>
						<div className="flex flex-col gap-2">
							<button
								type="button"
								onClick={() =>
									navigate({
										to: "/certification/$titleSlug/chapter/$chapterSlug/lesson/$loSlug",
										params: {
											titleSlug: slug,
											chapterSlug: nextAction.chapterSlug,
											loSlug: nextAction.loSlug,
										},
									})
								}
								className="w-full px-5 py-2.5 bg-sky-dark text-white rounded-xl font-semibold hover:bg-sky-dark/90 transition-colors shadow-md"
							>
								Continue Learning
							</button>
							{nextAction.chapterNum === 0 && chapter1 && (
								<button
									type="button"
									onClick={() =>
										navigate({
											to: "/certification/$titleSlug/chapter/$chapterSlug",
											params: {
												titleSlug: slug,
												chapterSlug: chapter1.slug,
											},
										})
									}
									className="text-sm text-gray-500 hover:text-gray-700"
								>
									Skip to Chapter 1
								</button>
							)}
						</div>
					</>
				)}
				{nextAction.type === "complete" && (
					<Link
						to="/todo"
						className="inline-block mt-2 px-4 py-2 bg-sage/20 text-sage-dark rounded-xl text-sm font-medium hover:bg-sage/30 transition-colors"
					>
						View Progress
					</Link>
				)}
			</div>
		</div>
	);
}

type ChapterStatus = "completed" | "in-progress" | "not-started" | "locked";

function RouteComponent() {
	const { slug } = Route.useParams();
	const { session } = Route.useLoaderData();
	const navigate = Route.useNavigate();

	const trpc = useTRPC();
	const titleQuery = useQuery(trpc.titles.bySlug.queryOptions({ slug }));
	const assessmentsQuery = useQuery(
		trpc.titles.assessments.queryOptions({ slug }),
	);

	const [showPaywall, setShowPaywall] = useState(false);

	const [selectedChapterSlug, setSelectedChapterSlug] = useState("");
	const [chapterRect, setChapterRect] = useState<DOMRect | null>(null);
	const handleSelectChapter = useCallback((chapterSlug: string) => {
		setSelectedChapterSlug(chapterSlug);
		const el = document.getElementById(`chapter-${chapterSlug}`);
		if (!el) return;
		setChapterRect(el.getBoundingClientRect());
	}, []);

	const { chapter: startChapterSlug } = Route.useSearch();
	useEffect(() => {
		if (!startChapterSlug || selectedChapterSlug !== "") return;
		handleSelectChapter(startChapterSlug);
		navigate({
			to: "/certification/$slug",
			params: { slug },
			search: {},
			replace: true,
		});
	}, [
		slug,
		navigate,
		startChapterSlug,
		handleSelectChapter,
		selectedChapterSlug,
	]);

	// Calculate overall progress
	const totalLOs =
		assessmentsQuery.data?.reduce((sum, ch) => sum + ch.los.length, 0) ?? 0;
	const completedLOs =
		assessmentsQuery.data?.reduce(
			(sum, ch) => sum + ch.los.filter((lo) => lo.isCompleted).length,
			0,
		) ?? 0;
	const overallProgress = totalLOs > 0 ? (completedLOs / totalLOs) * 100 : 0;

	// Determine chapter statuses
	const getChapterStatus = (chapter: {
		hasAccess: boolean;
		los: { isCompleted: boolean }[];
	}): ChapterStatus => {
		if (!chapter.hasAccess) return "locked";
		const completed = chapter.los.filter((lo) => lo.isCompleted).length;
		if (completed === chapter.los.length && chapter.los.length > 0)
			return "completed";
		if (completed > 0) return "in-progress";
		return "not-started";
	};

	const statusConfig = {
		completed: {
			badge: "Complete",
			badgeClass: "bg-sage/20 text-sage-dark",
			bgClass: "bg-sage/5 border-sage/30",
			ringColor: "text-sage",
		},
		"in-progress": {
			badge: "In Progress",
			badgeClass: "bg-golden/20 text-amber-700",
			bgClass: "bg-golden/5 border-golden/30",
			ringColor: "text-golden",
		},
		"not-started": {
			badge: "Not Started",
			badgeClass: "bg-gray-100 text-gray-500",
			bgClass: "bg-gray-50 border-gray-200",
			ringColor: "text-gray-300",
		},
		locked: {
			badge: "Locked",
			badgeClass: "bg-gray-200 text-gray-600",
			bgClass: "bg-gray-100 border-gray-300",
			ringColor: "text-gray-400",
		},
	};

	const category = getCategoryFromTags(titleQuery.data?.tags ?? []);
	const gradient = category ? CATEGORY_GRADIENTS[category] : DEFAULT_GRADIENT;

	return (
		<Layout title={titleQuery.data?.name} backTo="/certifications">
			<div className="max-w-5xl mx-auto px-4 space-y-6">
				{/* Header Card */}
				<div className="bg-white rounded-3xl shadow-md overflow-hidden">
					<div
						className="p-6 text-white"
						style={{
							background: `linear-gradient(to bottom right, ${gradient.from}, ${gradient.to})`,
							viewTransitionName: `folder-title-${titleQuery.data?.id}`,
						}}
					>
						<p className="text-xs uppercase tracking-wide font-medium text-white/80">
							{titleQuery.data?.tags.join(" • ")}
						</p>
						<h1 className="text-2xl font-bold mt-1">{titleQuery.data?.name}</h1>
					</div>

					<div className="p-6">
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
								color={gradient.accent}
							>
								<span className="text-sm font-bold text-gray-700">
									{Math.round(overallProgress)}%
								</span>
							</ProgressRing>
						</div>

						{/* Progress Bar */}
						<div className="h-2 bg-gray-100 rounded-full overflow-hidden">
							<div
								className="h-full transition-all duration-500 rounded-full"
								style={{
									width: `${overallProgress}%`,
									background: `linear-gradient(to right, ${gradient.from}, ${gradient.to})`,
								}}
							/>
						</div>
					</div>
				</div>

				{/* Action Card */}
				<div className="grid grid-cols-1 md:grid-cols-2 gap-6">
					{session ? (
						<NextActionCard slug={slug} />
					) : (
						// Only show "Get Started Free" if user hasn't purchased (no access to chapters beyond free tier)
						!assessmentsQuery.data?.some(
							(ch) => ch.num > 1 && ch.hasAccess,
						) && <AnonymousStartCard slug={slug} />
					)}
				</div>

				{/* Chapters */}
				<div className="bg-white rounded-3xl p-6 shadow-md">
					<div className="mb-6">
						<h2 className="text-lg font-bold text-gray-900">Chapters</h2>
						<p className="text-sm text-gray-500">
							{assessmentsQuery.data?.length ?? 0} chapters
						</p>
					</div>

					<div className="space-y-3">
						{assessmentsQuery.data?.map((chapter) => {
							const status = getChapterStatus(chapter);
							const config = statusConfig[status];
							const completedCount = chapter.los.filter(
								(lo) => lo.isCompleted,
							).length;
							const totalCount = chapter.los.length;
							const progressPercent =
								totalCount > 0 ? (completedCount / totalCount) * 100 : 0;

							return (
								<Dialog.Root
									key={chapter.id}
									open={selectedChapterSlug === chapter.slug}
									onOpenChange={(open) => {
										if (!open) {
											setSelectedChapterSlug("");
											setChapterRect(null);
										}
									}}
								>
									<Dialog.Trigger
										onClick={() =>
											status === "locked"
												? setShowPaywall(true)
												: handleSelectChapter(chapter.slug)
										}
										id={`chapter-${chapter.slug}`}
										className={clsx(
											"w-full rounded-2xl border p-4 flex items-center gap-4 transition-all duration-300 text-left",
											config.bgClass,
											status !== "locked" && "hover:shadow-md",
										)}
									>
										<ProgressRing
											progress={status === "locked" ? 0 : progressPercent}
											size={48}
											strokeWidth={4}
											className={config.ringColor}
										>
											{status === "locked" ? (
												<LockIcon className="text-gray-500" />
											) : status === "completed" ? (
												<CheckIcon className="w-5 h-5 text-sage-dark" />
											) : (
												<span className="font-bold text-gray-700">
													{chapter.num}
												</span>
											)}
										</ProgressRing>

										<div className="flex-1 min-w-0">
											<div className="flex items-center gap-2 flex-wrap">
												<span className="text-xs text-gray-500">
													{chapter.num === 0
														? "Getting Started"
														: `Chapter ${chapter.num}`}
												</span>
												<span
													className={clsx(
														"text-xs px-2 py-0.5 rounded-full font-medium",
														config.badgeClass,
													)}
												>
													{config.badge}
												</span>
											</div>
											<h3 className="font-semibold text-gray-900 truncate">
												{chapter.name}
											</h3>
											<p className="text-sm text-gray-500 mt-0.5">
												{status === "locked"
													? "Purchase to unlock"
													: `${completedCount} of ${totalCount} lessons`}
											</p>
										</div>

										{status === "locked" ? (
											<span className="px-4 py-2 bg-amber-500 text-white rounded-xl text-sm font-medium hover:bg-amber-600 transition-colors shrink-0">
												Unlock
											</span>
										) : status === "completed" ? (
											<span className="px-4 py-2 bg-sage/20 text-sage-dark rounded-xl text-sm font-medium shrink-0">
												Review
											</span>
										) : (
											<svg
												className="w-5 h-5 text-gray-400 shrink-0"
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
										)}
									</Dialog.Trigger>
									<Dialog.Portal>
										<Dialog.Overlay className="fixed inset-0 bg-black/10 backdrop-blur" />
										<Dialog.Content>
											<Dialog.Title className="sr-only">
												Chapter details
											</Dialog.Title>
											<Dialog.Description className="sr-only">
												A description of the chapter, its learning objects, and
												your progress.
											</Dialog.Description>
											<TitlePopupContent
												session={session}
												chapter={chapter}
												sourceRect={chapterRect}
												onShowPaywall={() => setShowPaywall(true)}
												titleColor={titleQuery.data?.color}
											/>
										</Dialog.Content>
									</Dialog.Portal>
								</Dialog.Root>
							);
						})}
					</div>
				</div>
			</div>

			<Paywall
				show={showPaywall}
				onClose={() => setShowPaywall(false)}
				title={titleQuery.data}
			/>
		</Layout>
	);
}
