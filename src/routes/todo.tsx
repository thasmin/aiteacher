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
import GoalsDialog from "../components/GoalsDialog";
import Layout from "../components/Layout";
import LoadingModal from "../components/LoadingModal";
import Paywall from "../components/Paywall";
import { useTRPC } from "../trpc/react";

const CalendarLineChart = React.lazy(
	() => import("../components/CalendarLineChart"),
);

// Type for ALU-based progress
type AluProgress = {
	status: "ok";
	contentModel: "alu";
	title: { id: number; slug: string; name: string; price: number };
	zones: {
		id: number;
		num: number;
		name: string;
		slug: string;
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

		// Get list of all titles to find an ALU one
		const titles = await queryClient.fetchQuery(
			trpc.titles.listWithChapters.queryOptions(),
		);
		const aluTitle = titles.find(
			(t) => t.contentModel === "alu" && t.zones.length > 0,
		);

		if (!aluTitle) {
			// No ALU titles available
			throw redirect({ to: "/certifications" });
		}

		// Get zones with completion status for the ALU title
		const zonesData = await queryClient.fetchQuery(
			trpc.zones.byTitle.queryOptions({ titleSlug: aluTitle.slug }),
		);

		// Get detailed zone info with ALUs
		const zonesWithAlus = await Promise.all(
			zonesData.zones.map((zone) =>
				queryClient.fetchQuery(
					trpc.zones.detail.queryOptions({
						titleSlug: aluTitle.slug,
						zoneSlug: zone.slug,
					}),
				),
			),
		);

		const progress: AluProgress = {
			status: "ok",
			contentModel: "alu",
			title: {
				id: aluTitle.id,
				slug: aluTitle.slug,
				name: aluTitle.name,
				price: 0, // Not needed for display
			},
			zones: zonesWithAlus.map((zd) => ({
				id: zd.zone.id,
				num: zd.zone.num,
				name: zd.zone.name,
				slug: zd.zone.slug,
				alus: zd.alus.map((alu) => ({
					id: alu.id,
					num: alu.num,
					name: alu.name,
					slug: alu.slug,
					completedAt: alu.isComplete ? new Date() : null,
					startedAt: alu.isStarted ? new Date() : null,
				})),
			})),
		};

		await Promise.all([
			queryClient.ensureQueryData(
				trpc.goals.getGoal.queryOptions({ titleId: progress.title.id }),
			),
			queryClient.ensureQueryData(
				trpc.session.getAluHistory.queryOptions({ titleId: progress.title.id }),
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

interface TodoZoneProps {
	status: "completed" | "in-progress" | "not-started" | "next-up";
	nextAluId?: number;
	titleSlug: string;
	zone: {
		id: number;
		num: number;
		name: string;
		slug: string;
		alus: {
			id: number;
			num: number;
			name: string;
			slug: string;
			completedAt: Date | null;
			startedAt: Date | null;
		}[];
	};
}
const TodoZone: React.FC<TodoZoneProps> = ({
	status,
	nextAluId,
	titleSlug,
	zone,
}) => {
	const textClasses = {
		completed: "text-sage",
		"in-progress": "text-golden",
		"not-started": "text-gray-light",
		"next-up": "text-sky-dark",
	};

	const completedCount = zone.alus.filter((alu) => alu.completedAt).length;
	const totalCount = zone.alus.length;

	return (
		<>
			<div className="flex items-center gap-1">
				<PctCircle
					percentage={totalCount > 0 ? (completedCount / totalCount) * 100 : 0}
					radius={status === "next-up" ? 20 : 12}
					strokeWidth={status === "next-up" ? 4 : 2}
					className={clsx("h-10 w-10 top-0 left-0")}
					text={zone.num}
				/>
				<div className="grow flex items-center gap-5">
					<div className="font-semibold">{zone.name}</div>
					<div className={clsx("text-xs", textClasses[status])}>
						{status.replaceAll("-", " ")}
					</div>
				</div>
				{status === "completed" && (
					<Link
						to="/certification/$titleSlug/zone/$zoneSlug"
						params={{
							titleSlug,
							zoneSlug: zone.slug,
						}}
						className="border-sage border-2 text-sage rounded-3xl p-2 text-sm font-semibold mx-1"
					>
						Review
					</Link>
				)}
				{status === "next-up" && (
					<Link
						className="mx-3 bg-sky-dark text-white rounded-3xl font-bold p-2.5"
						to="/certification/$titleSlug/zone/$zoneSlug/alu/$aluSlug"
						params={{
							titleSlug,
							zoneSlug: zone.slug,
							aluSlug:
								zone.alus.find((alu) => alu.id === nextAluId)?.slug ??
								zone.alus[0]?.slug ??
								"",
						}}
					>
						Study
					</Link>
				)}
				{status === "in-progress" && (
					<Link
						className="mx-2 bg-golden rounded-full p-2 text-sm font-semibold"
						to="/certification/$titleSlug/zone/$zoneSlug/alu/$aluSlug"
						params={{
							titleSlug,
							zoneSlug: zone.slug,
							aluSlug:
								zone.alus.find((alu) => !alu.completedAt)?.slug ??
								zone.alus[0]?.slug ??
								"",
						}}
					>
						Study
					</Link>
				)}
				{status === "not-started" && (
					<Link
						className="mx-2 border-gray-dark border-2 text-gray-dark bg-white rounded-full p-2 text-sm font-semibold"
						to="/certification/$titleSlug/zone/$zoneSlug/alu/$aluSlug"
						params={{
							titleSlug,
							zoneSlug: zone.slug,
							aluSlug: zone.alus[0]?.slug ?? "",
						}}
					>
						Start
					</Link>
				)}
			</div>

			{(status === "next-up" || status === "in-progress") && (
				<div className="mt-2 mx-3 flex flex-col gap-2">
					<div className="text-black text-center">Learning Units</div>
					<ol className="flex flex-col gap-2">
						{zone.alus.map((alu) => (
							<li
								key={alu.id}
								className={clsx(
									"flex flex-col gap-1 pl-2 justify-between font-light",
									alu.id === nextAluId
										? "bg-sky-dark/15 rounded-3xl shadow-inner px-1 py-2"
										: "text-sky-dark px-1",
								)}
							>
								<div className="flex items-center justify-between">
									<span>
										{alu.num}. {alu.name}
									</span>
									<Link
										className={clsx(
											"text-xs p-2 rounded-full text-sky-dark bg-white border-sky-dark border-2 font-semibold",
										)}
										to="/certification/$titleSlug/zone/$zoneSlug/alu/$aluSlug"
										params={{
											titleSlug,
											zoneSlug: zone.slug,
											aluSlug: alu.slug,
										}}
									>
										{alu.completedAt ? "Review" : "Study"}
									</Link>
								</div>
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
		trpc.session.getAluHistory.queryOptions({ titleId: progress.title.id }),
	);

	type Status = "completed" | "in-progress" | "not-started" | "next-up";
	const borderClasses = {
		completed: "border border-sage",
		"in-progress": "border border-golden",
		"not-started": "border border-gray-light",
		"next-up": "border-2 border-sky-dark shadow-lg",
	};

	// Compute zone statuses
	const zoneStatuses: Status[] = progress.zones.map((zone) => {
		if (zone.alus.length === 0) return "not-started";
		return zone.alus.every((alu) => alu.completedAt)
			? "completed"
			: zone.alus.some((alu) => alu.completedAt || alu.startedAt)
				? "in-progress"
				: "not-started";
	});

	// Find the next zone to work on
	const firstNotComplete = zoneStatuses.findIndex(
		(status) => status !== "completed",
	);
	let nextAluId: number | undefined;
	if (zoneStatuses[firstNotComplete]) {
		zoneStatuses[firstNotComplete] = "next-up";
		nextAluId = progress.zones[firstNotComplete].alus.find(
			(alu) => !alu.completedAt,
		)?.id;
	}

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

	// Calculate total ALUs for the chart
	const totalAlus = progress.zones.reduce(
		(total, zone) => total + zone.alus.length,
		0,
	);

	const remainingAlus = progress.zones.reduce(
		(total, zone) => total + zone.alus.filter((alu) => !alu.completedAt).length,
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
				remainingLOs={remainingAlus}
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
							totalLOs={totalAlus}
							targetDate={targetDate}
						/>
					</ClientOnly>

					<h1 className="text-2xl font-bold mb-4">To-Do List</h1>
					<ol className="flex flex-col gap-2">
						{progress.zones.map((zone, index) => (
							<Fragment key={zone.id}>
								<li
									className={clsx(
										"px-2 rounded-2xl",
										borderClasses[zoneStatuses[index]],
										zoneStatuses[index] !== "next-up" && "mx-2 opacity-80",
										zoneStatuses[index] === "next-up" ? "py-2" : "py-0.5",
										zoneStatuses[index] === "completed" && "bg-sage/5",
									)}
								>
									<TodoZone
										status={zoneStatuses[index]}
										titleSlug={progress.title.slug}
										zone={zone}
										nextAluId={nextAluId}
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
