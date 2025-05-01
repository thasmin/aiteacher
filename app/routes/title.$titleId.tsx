import * as Progress from "@radix-ui/react-progress";
import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import clsx from "clsx";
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
					<div
						key={chapter.chapterId}
						style={{ viewTransitionName: `chapter-${index}` }}
						className="w-[200px] h-[300px] px-6 py-10 bg-white rounded-[2rem] flex flex-col gap-2 relative"
					>
						{chapter.score && (
							<div className="absolute top-1 right-1 w-11 h-11 rounded-full text-2xl bg-[#EEFFCB] flex items-center justify-center">
								{scoreToGrade(+chapter.score)}
							</div>
						)}
						<div className="text-xs">Chapter {index + 1}</div>
						<div className="font-semibold text-sm">{chapter.chapterName}</div>
						<div className="mt-2 text-sm">chapter description</div>
					</div>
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
