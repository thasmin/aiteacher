import * as Progress from "@radix-ui/react-progress";
import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { sql } from "bun";
import clsx from "clsx";
import { useState } from "react";
import Layout from "../components/Layout";
import Paywall from "../components/Paywall";
import { getSession } from "../lib/auth";
import { loadSession } from "../lib/authClient";
import { titleQueryOptions } from "../lib/queries";

interface AssessmentData {
	chapter_id: number;
	chapter_name: string;
	chapter_num: number;
	score: number;
	has_access: boolean;
}
const loadIndexAssessments = createServerFn({ method: "GET" }).handler(
	async () => {
		const session = await getSession();
		if (!session) return [];
		// TODO: properly choose a title id
		const titleId = session.titleId ?? 1;
		const assessments: AssessmentData[] = await sql`
		SELECT c.id chapter_id, c.name chapter_name, c.num chapter_num, cs.score, acc.has_access
		FROM chapters c
			LEFT JOIN chapter_scores cs ON c.id = cs.chapter_id AND cs.user_id = ${session.userId}
			JOIN has_access acc ON acc.chapter_id = c.id AND acc.user_id = ${session.userId}
		WHERE c.title_id = ${titleId}
	  ORDER BY c.num
	`;
		return assessments.map((a) => ({
			chapterId: a.chapter_id,
			chapterName: a.chapter_name,
			chapterNum: a.chapter_num,
			score: a.score ? +a.score : null,
			hasAccess: a.has_access,
		}));
	},
);

const assessemntsQueryOptions = (titleId?: number) => ({
	queryKey: ["title", titleId, "assessments"],
	queryFn: () => loadIndexAssessments(),
	enabled: !!titleId,
});

export const Route = createFileRoute("/")({
	component: Home,
	loader: async ({ context: { queryClient } }) => {
		const session = await loadSession();
		if (!session) throw redirect({ href: "/login" });
		await Promise.all([
			queryClient.ensureQueryData(assessemntsQueryOptions(session.titleId)),
		]);
		return { session };
	},
});

function Home() {
	const { session } = Route.useLoaderData();
	const titleQuery = useQuery(titleQueryOptions(session?.titleId));
	const assessmentsQuery = useQuery(assessemntsQueryOptions(session?.titleId));

	const [showPaywall, setShowPaywall] = useState(false);

	const progressMax = (assessmentsQuery.data?.length ?? 0) * 100;
	const progressValue = (assessmentsQuery.data ?? [])
		.map((a) => a.score ?? 0)
		.reduce((a, b) => a + b, 0);

	if (!session) return null;

	return (
		<Layout>
			<h1 className="text-2xl">{titleQuery.data?.name} Progress</h1>
			<p>
				Each chapter starts with a question for you to show what you know. We'll
				create lessons to round out your knowledge.
			</p>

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
					const color = !chapter.score
						? "gray"
						: chapter.score >= 90
							? "green"
							: chapter.score >= 80
								? "blue"
								: chapter.score >= 70
									? "amber"
									: "orange";
					return (
						<div
							key={chapter.chapterId}
							className={clsx(
								"transition-all duration-200 border-2 rounded-xl p-3 flex flex-col gap-2",
								color === "green" && "text-green-800 border-green-600",
								color === "blue" && "text-blue-800 border-blue-600",
								color === "amber" && "text-amber-800 border-amber-600",
								color === "orange" && "text-orange-800 border-orange-600",
								color === "gray" && "text-gray-600 border-gray-400",
							)}
						>
							<div className="text-xl">{chapter.chapterName}</div>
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
											value={chapter.score}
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
													transform: `translateX(-${100 - chapter.score}%)`,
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
										params={{ chapterId: chapter.chapterId }}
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
										params={{ chapterId: chapter.chapterId }}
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
