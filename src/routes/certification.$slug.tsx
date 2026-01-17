import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import clsx from "clsx";
import { useState } from "react";
import * as z from "zod/v4";
import Layout from "../components/Layout";
import Paywall from "../components/Paywall";
import { useStartLearning } from "../hooks/useStartLearning";
import { useTRPC } from "../trpc/react";

// KGS helpers
function getKGSLabel(score: number): { label: string; color: string } {
	if (score < 0.3) return { label: "Mastered", color: "text-green-600" };
	if (score < 0.5) return { label: "Good", color: "text-sky-600" };
	if (score < 0.7) return { label: "Needs Work", color: "text-amber-600" };
	return { label: "Knowledge Gap", color: "text-red-600" };
}

function getKGSBarColor(score: number): string {
	if (score < 0.3) return "bg-green-500";
	if (score < 0.5) return "bg-sky-500";
	if (score < 0.7) return "bg-amber-500";
	return "bg-red-500";
}

export const Route = createFileRoute("/certification/$slug")({
	component: RouteComponent,
	params: z.object({ slug: z.string() }),
	loader: async ({ context: { queryClient, trpc, session }, params }) => {
		await queryClient.ensureQueryData(
			trpc.titles.bySlug.queryOptions({ slug: params.slug }),
		);
		return { session };
	},
});

interface AnonymousStartCardProps {
	slug: string;
}

function AnonymousStartCard({ slug }: AnonymousStartCardProps) {
	const trpc = useTRPC();
	const titleQuery = useQuery(trpc.titles.bySlug.queryOptions({ slug }));

	const { email, setEmail, isStarting, handleStartLearning } = useStartLearning(
		{
			titleSlug: slug,
			chapters: undefined,
		},
	);

	return (
		<div
			className="w-full md:w-auto md:flex-1 md:min-w-[300px] md:max-w-[400px] h-[240px] md:h-[300px] rounded-3xl border border-[#EAEAEA] shadow-lg order-first md:order-none"
			style={{ background: `${titleQuery.data?.color ?? "#fdf6f0"}50` }}
		>
			<div className="bg-white/90 rounded-3xl p-6 h-full flex flex-col justify-center items-center text-center">
				<h3 className="font-semibold mb-2 text-lg">Get started for free!</h3>
				<p className="text-sm mb-4 text-gray-600">
					Jump right in, no credit card required.
				</p>
				<Dialog.Root>
					<Dialog.Trigger
						disabled={isStarting}
						className="bg-sky-dark disabled:opacity-50 text-white px-6 py-3 rounded-lg text-sm font-medium transition-all hover:scale-105 disabled:scale-100"
					>
						{isStarting ? "Starting..." : "Start Learning"}
					</Dialog.Trigger>
					<Dialog.Portal>
						<Dialog.Overlay className="fixed inset-0 bg-black/10 backdrop-blur" />
						<Dialog.Content className="fixed inset-0 flex items-center justify-center">
							<div className="bg-white rounded-3xl shadow-lg border-3 border-sky p-3 md:p-6 mx-4 lg:min-w-sm relative">
								<Dialog.Close className="absolute top-3 right-3 text-gray-500 hover:text-gray-700">
									<svg
										className="h-6 w-6"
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
								<Dialog.Title>
									Enter your email address to get started
								</Dialog.Title>
								<Dialog.Description className="text-sm text-gray-600">
									We'll use this email to track your progress.
								</Dialog.Description>
								<input
									type="email"
									placeholder="Enter your email"
									className="mt-4 w-full px-3 py-2 border rounded-lg text-sm"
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
									className="mt-4 bg-sky-dark disabled:opacity-50 text-white px-6 py-3 rounded-lg text-sm font-medium transition-all hover:scale-105 disabled:scale-100 w-full"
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

interface AluTitleViewProps {
	slug: string;
}

function AluTitleView({ slug }: AluTitleViewProps) {
	const trpc = useTRPC();
	const progressQuery = useQuery(
		trpc.alu.getProgress.queryOptions({ titleSlug: slug }),
	);
	const [showPaywall, setShowPaywall] = useState(false);

	if (!progressQuery.data) {
		return (
			<div className="flex items-center justify-center py-12">
				<div className="w-8 h-8 border-2 border-gray-300 border-t-gray-600 rounded-full animate-spin" />
			</div>
		);
	}

	const { zones, kgsStats, loScores } = progressQuery.data;
	const totalAlus = zones.reduce((sum, z) => sum + z.totalAlus, 0);
	const completedAlus = zones.reduce((sum, z) => sum + z.completedAlus, 0);

	// Group LO scores by zone for display
	const loScoresByZone = new Map<number, typeof loScores>();
	for (const lo of loScores) {
		const existing = loScoresByZone.get(lo.zoneId) ?? [];
		existing.push(lo);
		loScoresByZone.set(lo.zoneId, existing);
	}

	// Find next action - first zone that's in progress or not started (and not locked)
	const inProgressZone = zones.find(
		(z) => z.completedAlus > 0 && !z.isComplete && !z.isLocked,
	);
	const nextZone =
		inProgressZone ?? zones.find((z) => !z.isComplete && !z.isLocked);
	const allComplete = zones.every((z) => z.isComplete);
	const nextLockedZone = zones.find((z) => z.isLocked && !z.isComplete);

	return (
		<div className="space-y-6">
			{/* Next Steps Card */}
			<div className="bg-gradient-to-r from-sky-50 to-sky-100 rounded-2xl p-6 border border-sky-200">
				{allComplete ? (
					<div data-testid="all-zones-complete" className="text-center">
						<div className="w-16 h-16 bg-green-500 rounded-full flex items-center justify-center mx-auto mb-4">
							<svg
								className="w-8 h-8 text-white"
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
						</div>
						<h2 className="text-xl font-bold text-green-800 mb-2">
							All Zones Complete!
						</h2>
						<p className="text-green-600">
							You've completed all ALUs in this certification. Review your
							progress below.
						</p>
					</div>
				) : nextZone ? (
					<div className="flex items-center justify-between gap-4">
						<div>
							<h2 className="text-lg font-semibold text-gray-900 mb-1">
								{inProgressZone ? "Continue Learning" : "Get Started"}
							</h2>
							<p className="text-gray-600 mb-1">
								{inProgressZone
									? `You're making progress in Zone ${nextZone.num}: ${nextZone.name}`
									: `Start with Zone ${nextZone.num}: ${nextZone.name}`}
							</p>
							<p className="text-sm text-gray-500">
								{nextZone.completedAlus} of {nextZone.totalAlus} ALUs completed
							</p>
						</div>
						<Link
							to="/certification/$titleSlug/zone/$zoneSlug"
							params={{ titleSlug: slug, zoneSlug: nextZone.slug }}
							className="px-6 py-3 bg-sky-dark text-white rounded-xl font-medium hover:bg-sky-dark/90 transition-all flex-shrink-0"
						>
							{inProgressZone ? "Continue" : "Start"}
						</Link>
					</div>
				) : nextLockedZone ? (
					<div className="flex items-center justify-between gap-4">
						<div>
							<h2 className="text-lg font-semibold text-gray-900 mb-1">
								Unlock More Zones
							</h2>
							<p className="text-gray-600 mb-1">
								Purchase to continue with Zone {nextLockedZone.num}:{" "}
								{nextLockedZone.name}
							</p>
							<p className="text-sm text-gray-500">
								{nextLockedZone.totalAlus} ALUs available
							</p>
						</div>
						<button
							type="button"
							onClick={() => setShowPaywall(true)}
							className="px-6 py-3 bg-amber-500 text-white rounded-xl font-medium hover:bg-amber-600 transition-all flex-shrink-0"
						>
							Unlock Now
						</button>
					</div>
				) : null}
			</div>

			{/* Overall Stats */}
			<div className="grid grid-cols-2 md:grid-cols-4 gap-4">
				<div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
					<div className="text-3xl font-bold text-sky-dark">
						{completedAlus}/{totalAlus}
					</div>
					<div className="text-sm text-gray-500">ALUs Completed</div>
				</div>
				<div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
					<div className="text-3xl font-bold text-green-600">
						{kgsStats.masteredCount}
					</div>
					<div className="text-sm text-gray-500">Mastered Objectives</div>
				</div>
				<div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
					<div className="text-3xl font-bold text-red-600">
						{kgsStats.gapCount}
					</div>
					<div className="text-sm text-gray-500">Knowledge Gaps</div>
				</div>
				<div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
					<div className="text-3xl font-bold text-gray-600">{zones.length}</div>
					<div className="text-sm text-gray-500">Zones</div>
				</div>
			</div>

			{/* Zone Cards */}
			<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
				{zones.map((zone) => {
					const zoneLOs = loScoresByZone.get(zone.id) ?? [];
					const avgScore =
						zoneLOs.length > 0
							? zoneLOs.reduce((sum, lo) => sum + lo.score, 0) / zoneLOs.length
							: null;

					const cardContent = (
						<>
							<div className="flex items-start justify-between mb-3">
								<div>
									<div className="text-xs text-gray-500 mb-1">
										Zone {zone.num}
									</div>
									<h3 className="font-semibold">{zone.name}</h3>
								</div>
								{zone.isLocked ? (
									<div
										data-testid="zone-lock-icon"
										className="w-8 h-8 bg-gray-400 rounded-full flex items-center justify-center"
									>
										<svg
											className="w-4 h-4 text-white"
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
									</div>
								) : zone.isComplete ? (
									<div
										data-testid="zone-complete-badge"
										className="w-8 h-8 bg-green-500 rounded-full flex items-center justify-center"
									>
										<svg
											className="w-5 h-5 text-white"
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
									</div>
								) : null}
							</div>

							{/* ALU Progress */}
							<div className="mb-3">
								<div className="flex justify-between text-sm text-gray-500 mb-1">
									<span>ALUs</span>
									<span>
										{zone.completedAlus}/{zone.totalAlus}
									</span>
								</div>
								<div className="h-2 bg-gray-100 rounded-full overflow-hidden">
									<div
										className="h-full bg-sky-dark transition-all"
										style={{
											width: `${zone.totalAlus > 0 ? (zone.completedAlus / zone.totalAlus) * 100 : 0}%`,
										}}
									/>
								</div>
							</div>

							{/* Average KGS */}
							{avgScore !== null && (
								<div>
									<div className="flex justify-between items-center">
										<span className="text-sm text-gray-500">Avg. Mastery</span>
										<span
											className={clsx(
												"text-sm font-medium",
												getKGSLabel(avgScore).color,
											)}
										>
											{Math.round((1 - avgScore) * 100)}%
										</span>
									</div>
									<div className="mt-1 h-2 bg-gray-100 rounded-full overflow-hidden">
										<div
											className={clsx(
												"h-full transition-all",
												getKGSBarColor(avgScore),
											)}
											style={{ width: `${Math.round((1 - avgScore) * 100)}%` }}
										/>
									</div>
								</div>
							)}

							{zoneLOs.length === 0 && !zone.isLocked && (
								<p className="text-sm text-gray-400 italic">Not started</p>
							)}

							{zone.isLocked && (
								<p className="text-sm text-amber-600 font-medium">
									Purchase to unlock
								</p>
							)}
						</>
					);

					if (zone.isLocked) {
						return (
							<button
								key={zone.id}
								type="button"
								data-testid={`zone-card-${zone.num}`}
								onClick={() => setShowPaywall(true)}
								className={clsx(
									"block w-full text-left p-5 rounded-2xl border-2 transition-all hover:shadow-lg cursor-pointer",
									"bg-gray-50 border-gray-300 hover:border-amber-400",
								)}
							>
								{cardContent}
							</button>
						);
					}

					return (
						<Link
							key={zone.id}
							data-testid={`zone-card-${zone.num}`}
							to="/certification/$titleSlug/zone/$zoneSlug"
							params={{ titleSlug: slug, zoneSlug: zone.slug }}
							className={clsx(
								"block p-5 rounded-2xl border-2 transition-all hover:shadow-lg",
								zone.isComplete
									? "bg-green-50 border-green-200"
									: zone.completedAlus > 0
										? "bg-amber-50 border-amber-200"
										: "bg-white border-gray-200 hover:border-sky",
							)}
						>
							{cardContent}
						</Link>
					);
				})}
			</div>

			{/* Learning Objectives Detail */}
			{loScores.length > 0 && (
				<div className="bg-white rounded-2xl shadow-lg p-6">
					<h2 className="text-lg font-semibold mb-4">
						Learning Objectives Progress
					</h2>
					<div className="space-y-3 max-h-[400px] overflow-y-auto">
						{loScores.map((lo) => {
							const kgsInfo = getKGSLabel(lo.score);
							const masteryPercent = Math.round((1 - lo.score) * 100);

							return (
								<div
									key={lo.loId}
									className="flex items-center gap-4 p-3 bg-gray-50 rounded-lg"
								>
									<div className="flex-1 min-w-0">
										<div className="text-sm font-medium truncate">
											{lo.loName}
										</div>
										<div className="text-xs text-gray-500">
											{lo.zoneName} &gt; {lo.aluName}
										</div>
									</div>
									<div className="flex items-center gap-3 flex-shrink-0">
										<div className="w-24 h-2 bg-gray-200 rounded-full overflow-hidden">
											<div
												className={clsx(
													"h-full transition-all",
													getKGSBarColor(lo.score),
												)}
												style={{ width: `${masteryPercent}%` }}
											/>
										</div>
										<div
											className={clsx(
												"text-sm font-medium w-20 text-right",
												kgsInfo.color,
											)}
										>
											{kgsInfo.label}
										</div>
									</div>
								</div>
							);
						})}
					</div>
				</div>
			)}

			{/* Paywall Modal */}
			<Paywall
				show={showPaywall}
				onClose={() => setShowPaywall(false)}
				title={
					progressQuery.data.title.price
						? {
								id: progressQuery.data.title.id,
								name: progressQuery.data.title.name,
								slug: progressQuery.data.title.slug,
								price: progressQuery.data.title.price,
							}
						: undefined
				}
			/>
		</div>
	);
}

function RouteComponent() {
	const { slug } = Route.useParams();
	const { session } = Route.useLoaderData();

	const trpc = useTRPC();
	const titleQuery = useQuery(trpc.titles.bySlug.queryOptions({ slug }));

	return (
		<Layout title={titleQuery.data?.name} backTo="/certifications">
			{session ? (
				<AluTitleView slug={slug} />
			) : (
				<div className="flex flex-wrap gap-5 md:gap-7 isolate justify-center md:justify-start">
					<div
						className="rounded-3xl border border-[#EAEAEA] shadow-lg w-[180px] md:w-[210px] h-[240px] md:h-[300px]"
						style={{
							background: `${titleQuery.data?.color ?? "#fdf6f0"}50`,
							viewTransitionName: `folder-title-${titleQuery.data?.id}`,
						}}
					>
						<div className="h-full rounded-3xl flex flex-col justify-end p-4 gap-2">
							<p className="text-xs text-gray-600 uppercase tracking-wide font-medium">
								{titleQuery.data?.tags.join(", ")}
							</p>
							<p className="font-bold text-gray-900">
								{titleQuery.data?.name}
							</p>
						</div>
					</div>
					<AnonymousStartCard slug={slug} />
				</div>
			)}
		</Layout>
	);
}
