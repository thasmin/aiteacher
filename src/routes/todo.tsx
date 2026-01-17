import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import clsx from "clsx";
import type React from "react";
import { useState } from "react";
import GoalsDialog from "../components/GoalsDialog";
import Layout from "../components/Layout";
import LoadingModal from "../components/LoadingModal";
import Paywall from "../components/Paywall";

// Type for ALU-based progress
type AluProgress = {
	status: "ok";
	contentModel: "alu";
	title: {
		id: number;
		slug: string;
		name: string;
		price: number;
		currency: string;
	};
	hasTitleAccess: boolean;
	zones: {
		id: number;
		num: number;
		name: string;
		slug: string;
		isLocked: boolean;
		alus: {
			id: number;
			num: number;
			name: string;
			slug: string;
			completedAt: Date | null;
			startedAt: Date | null;
		}[];
	}[];
};

export const Route = createFileRoute("/todo")({
	component: RouteComponent,
	loader: async ({ context: { session, queryClient, trpc } }) => {
		if (!session) throw redirect({ to: "/login" });

		// Get list of all titles to find one with zones
		const titles = await queryClient.fetchQuery(
			trpc.titles.listWithZones.queryOptions(),
		);
		const titleWithZones = titles.find((t) => t.zones.length > 0);

		if (!titleWithZones) {
			// No titles with zones available
			throw redirect({ to: "/certifications" });
		}

		// Get zones with completion status and access info for the ALU title
		const zonesData = await queryClient.fetchQuery(
			trpc.zones.byTitle.queryOptions({ titleSlug: titleWithZones.slug }),
		);

		// Get detailed zone info with ALUs - only for unlocked zones
		const unlockedZones = zonesData.zones.filter((z) => !z.isLocked);
		const zonesWithAlus = await Promise.all(
			unlockedZones.map((zone) =>
				queryClient.fetchQuery(
					trpc.zones.detail.queryOptions({
						titleSlug: titleWithZones.slug,
						zoneSlug: zone.slug,
					}),
				),
			),
		);

		// Create a map of zone details by id
		const zoneDetailsMap = new Map(
			zonesWithAlus.map((zd) => [zd.zone.id, zd]),
		);

		const progress: AluProgress = {
			status: "ok",
			contentModel: "alu",
			title: {
				id: zonesData.title.id,
				slug: zonesData.title.slug,
				name: zonesData.title.name,
				price: zonesData.title.price ?? 0,
				currency: zonesData.title.currency ?? "usd",
			},
			hasTitleAccess: zonesData.hasTitleAccess,
			zones: zonesData.zones.map((zone) => {
				const details = zoneDetailsMap.get(zone.id);
				return {
					id: zone.id,
					num: zone.num,
					name: zone.name,
					slug: zone.slug,
					isLocked: zone.isLocked,
					alus: details
						? details.alus.map((alu) => ({
								id: alu.id,
								num: alu.num,
								name: alu.name,
								slug: alu.slug,
								completedAt: alu.isComplete ? new Date() : null,
								startedAt: alu.isStarted ? new Date() : null,
							}))
						: [], // Locked zones have no ALU details
				};
			}),
		};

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

// Zone status type
type ZoneStatus =
	| "completed"
	| "in-progress"
	| "not-started"
	| "next-up"
	| "locked";

// Lock icon for locked zones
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

interface TodoZoneProps {
	status: ZoneStatus;
	nextAluId?: number;
	titleSlug: string;
	zone: {
		id: number;
		num: number;
		name: string;
		slug: string;
		isLocked: boolean;
		alus: {
			id: number;
			num: number;
			name: string;
			slug: string;
			completedAt: Date | null;
			startedAt: Date | null;
		}[];
	};
	isExpanded: boolean;
	onToggle: () => void;
	onUnlockClick?: () => void;
}

const TodoZone: React.FC<TodoZoneProps> = ({
	status,
	nextAluId,
	titleSlug,
	zone,
	isExpanded,
	onToggle,
	onUnlockClick,
}) => {
	const completedCount = zone.alus.filter((alu) => alu.completedAt).length;
	const totalCount = zone.alus.length;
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
		locked: {
			badge: "Locked",
			badgeClass: "bg-gray-200 text-gray-600",
			ringColor: "text-gray-400",
		},
	};

	const config = statusConfig[status];
	const showDetails = isExpanded || status === "next-up";

	return (
		<div
			data-testid={`todo-zone-${zone.num}`}
			className={clsx(
				"rounded-2xl transition-all duration-300",
				status === "next-up"
					? "bg-gradient-to-br from-sky-50 to-white border-2 border-sky-dark/30 shadow-lg"
					: status === "completed"
						? "bg-sage/5 border border-sage/30"
						: status === "in-progress"
							? "bg-golden/5 border border-golden/30"
							: status === "locked"
								? "bg-gray-100 border border-gray-300"
								: "bg-gray-50 border border-gray-200",
			)}
		>
			{/* Zone Header */}
			<button
				type="button"
				onClick={status === "locked" ? onUnlockClick : onToggle}
				className="w-full p-4 flex items-center gap-4"
			>
				<ProgressRing
					progress={status === "locked" ? 0 : progressPercent}
					size={status === "next-up" ? 56 : 48}
					strokeWidth={status === "next-up" ? 5 : 4}
					className={config.ringColor}
				>
					{status === "locked" ? (
						<LockIcon className="text-gray-500" />
					) : (
						<span
							className={clsx(
								"font-bold",
								status === "next-up" ? "text-lg" : "text-base",
								status === "completed" ? "text-sage-dark" : "text-gray-700",
							)}
						>
							{zone.num}
						</span>
					)}
				</ProgressRing>

				<div className="flex-1 text-left">
					<div className="flex items-center gap-2 flex-wrap">
						<h3
							className={clsx(
								"font-semibold",
								status === "next-up" ? "text-lg" : "text-base",
								status === "locked" && "text-gray-600",
							)}
						>
							{zone.name}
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
						{status === "locked"
							? "Purchase to unlock"
							: `${completedCount} of ${totalCount} lessons complete`}
					</p>
				</div>

				{/* Action Button */}
				{status === "locked" ? (
					<span className="px-4 py-2 bg-amber-500 text-white rounded-xl text-sm font-medium hover:bg-amber-600 transition-colors">
						Unlock
					</span>
				) : status === "completed" ? (
					<Link
						to="/certification/$titleSlug/zone/$zoneSlug"
						params={{ titleSlug, zoneSlug: zone.slug }}
						onClick={(e) => e.stopPropagation()}
						className="px-4 py-2 bg-sage/20 text-sage-dark rounded-xl text-sm font-medium hover:bg-sage/30 transition-colors"
					>
						Review
					</Link>
				) : status === "next-up" ? (
					<Link
						to="/certification/$titleSlug/zone/$zoneSlug/alu/$aluSlug"
						params={{
							titleSlug,
							zoneSlug: zone.slug,
							aluSlug:
								zone.alus.find((alu) => alu.id === nextAluId)?.slug ??
								zone.alus[0]?.slug ??
								"",
						}}
						onClick={(e) => e.stopPropagation()}
						className="px-5 py-2.5 bg-sky-dark text-white rounded-xl font-semibold hover:bg-sky-dark/90 transition-colors shadow-md"
					>
						Start Learning
					</Link>
				) : status === "in-progress" ? (
					<Link
						to="/certification/$titleSlug/zone/$zoneSlug/alu/$aluSlug"
						params={{
							titleSlug,
							zoneSlug: zone.slug,
							aluSlug:
								zone.alus.find((alu) => !alu.completedAt)?.slug ??
								zone.alus[0]?.slug ??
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

			{/* Expanded ALU List */}
			{showDetails && zone.alus.length > 0 && (
				<div className="px-4 pb-4">
					<div className="border-t border-gray-200/50 pt-3 mt-1">
						<div className="space-y-2">
							{zone.alus.map((alu) => {
								const isNext = alu.id === nextAluId;
								const isComplete = !!alu.completedAt;
								const isStarted = !!alu.startedAt;

								return (
									<Link
										key={alu.id}
										to="/certification/$titleSlug/zone/$zoneSlug/alu/$aluSlug"
										params={{
											titleSlug,
											zoneSlug: zone.slug,
											aluSlug: alu.slug,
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
														: isStarted
															? "bg-golden text-amber-900"
															: "bg-gray-200 text-gray-600",
											)}
										>
											{isComplete ? <CheckIcon className="w-4 h-4" /> : alu.num}
										</div>

										<span
											className={clsx(
												"flex-1 text-sm",
												isComplete && "text-gray-600",
												isNext && "font-medium text-sky-dark",
											)}
										>
											{alu.name}
										</span>

										<span
											className={clsx(
												"text-xs px-2 py-1 rounded-lg font-medium shrink-0",
												isComplete
													? "text-sage-dark"
													: isNext
														? "bg-sky-dark text-white"
														: isStarted
															? "text-amber-600"
															: "bg-sky-dark text-white",
											)}
										>
											{isComplete
												? "Done"
												: isNext
													? "Start"
													: isStarted
														? "Resume"
														: "Start"}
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
	const [expandedZones, setExpandedZones] = useState<Set<number>>(new Set());

	// Compute zone statuses
	const zoneStatuses: ZoneStatus[] = progress.zones.map((zone) => {
		if (zone.isLocked) return "locked";
		if (zone.alus.length === 0) return "not-started";
		return zone.alus.every((alu) => alu.completedAt)
			? "completed"
			: zone.alus.some((alu) => alu.completedAt || alu.startedAt)
				? "in-progress"
				: "not-started";
	});

	// Find the next zone to work on (must be unlocked)
	const firstNotComplete = zoneStatuses.findIndex(
		(status) => status !== "completed" && status !== "locked",
	);
	let nextAluId: number | undefined;
	if (firstNotComplete !== -1 && zoneStatuses[firstNotComplete]) {
		zoneStatuses[firstNotComplete] = "next-up";
		nextAluId = progress.zones[firstNotComplete].alus.find(
			(alu) => !alu.completedAt,
		)?.id;
	}

	const toggleZone = (zoneId: number) => {
		setExpandedZones((prev) => {
			const next = new Set(prev);
			if (next.has(zoneId)) {
				next.delete(zoneId);
			} else {
				next.add(zoneId);
			}
			return next;
		});
	};

	// Calculate stats (only count unlocked zones)
	const unlockedZones = progress.zones.filter((z) => !z.isLocked);
	const totalAlus = unlockedZones.reduce(
		(total, zone) => total + zone.alus.length,
		0,
	);
	const completedAlus = unlockedZones.reduce(
		(total, zone) => total + zone.alus.filter((alu) => alu.completedAt).length,
		0,
	);
	const remainingAlus = totalAlus - completedAlus;
	const overallProgress = totalAlus > 0 ? (completedAlus / totalAlus) * 100 : 0;
	const lockedZoneCount = progress.zones.filter((z) => z.isLocked).length;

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
				remainingLOs={remainingAlus}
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
									{completedAlus} / {totalAlus}{" "}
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

				{/* Learning Zones */}
				<div className="bg-white rounded-3xl p-6 shadow-md">
					<div className="mb-6">
						<h2 className="text-lg font-bold text-gray-900">Learning Zones</h2>
						<p className="text-sm text-gray-500">
							{
								zoneStatuses.filter(
									(s) => s !== "completed" && s !== "locked",
								).length
							}{" "}
							zones to complete
							{lockedZoneCount > 0 && ` • ${lockedZoneCount} locked`}
						</p>
					</div>

					<div className="space-y-3">
						{progress.zones.map((zone, index) => (
							<TodoZone
								key={zone.id}
								status={zoneStatuses[index]}
								titleSlug={progress.title.slug}
								zone={zone}
								nextAluId={nextAluId}
								isExpanded={expandedZones.has(zone.id)}
								onToggle={() => toggleZone(zone.id)}
								onUnlockClick={() => setShowPaywall(true)}
							/>
						))}
					</div>
				</div>
			</div>
		</Layout>
	);
}
