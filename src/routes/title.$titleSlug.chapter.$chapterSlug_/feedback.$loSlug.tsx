import Bugsnag from "@bugsnag/js";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useSubscription } from "@trpc/tanstack-react-query";
import { useState } from "react";
import z from "zod";
import Layout from "../../components/Layout";
import LoadingModal from "../../components/LoadingModal";
import { stripedBorderStyle } from "../../lib/clientUtils";
import { ArrowIcon } from "../../lib/icons";
import type { StreamedAnswer } from "../../trpc/los";
import { useTRPC } from "../../trpc/react";

export const Route = createFileRoute(
	"/title/$titleSlug/chapter/$chapterSlug_/feedback/$loSlug",
)({
	component: RouteComponent,
	params: z.object({
		titleSlug: z.string(),
		chapterSlug: z.string(),
		loSlug: z.string(),
	}),
	loader: async ({
		context: { queryClient, trpc, session },
		params: { titleSlug, chapterSlug, loSlug },
		location,
	}) => {
		if (!session)
			throw redirect({ to: "/login", search: { back: location.pathname } });
		await Promise.all([
			queryClient.ensureQueryData(
				trpc.chapters.bySlug.queryOptions({ titleSlug, chapterSlug }),
			),
			trpc.los.getFeedbackStatus.queryOptions({
				titleSlug,
				chapterSlug,
				loSlug,
			}),
		]);
		return { session, titleSlug, chapterSlug };
	},
});

function RouteComponent() {
	const trpc = useTRPC();
	const { titleSlug, chapterSlug, loSlug } = Route.useParams();

	const titleQuery = useQuery(
		trpc.chapters.bySlug.queryOptions({ titleSlug, chapterSlug }),
	);
	const feedbackQuery = useQuery(
		trpc.los.getFeedbackStatus.queryOptions({ titleSlug, chapterSlug, loSlug }),
	);

	const [answers, setAnswers] = useState<StreamedAnswer[]>([]);
	useSubscription({
		...trpc.los.feedbackSubscription.subscriptionOptions(
			{ evalId: feedbackQuery.data?.evalId ?? -1 },
			{
				onData: (data: StreamedAnswer) => {
					if (!data) return;
					setAnswers((prev) => {
						const existing = prev.find((p) => p.questionId === data.questionId);
						return [
							...prev.filter((p) => p.questionId !== data.questionId),
							{ ...existing, ...data },
						];
					});
				},
				onError: (error) => Bugsnag.notify(error.message),
			},
		),
		enabled: !!feedbackQuery.data?.evalId,
	});

	if (!feedbackQuery.data)
		return (
			<Layout>
				<LoadingModal show={true} />
			</Layout>
		);

	const { lo } = feedbackQuery.data;
	const questions = feedbackQuery.data.questions.map((q) => ({
		...q,
		...answers.find((a) => a.questionId === q.id),
	}));

	return (
		<Layout
			title={
				titleQuery.data ? (
					<div className="text-center">
						Chapter {titleQuery.data.chapterNum}
						<span className="inline-block w-2 md:w-4" />
						<span className="font-semibold">{titleQuery.data.chapterName}</span>
					</div>
				) : undefined
			}
		>
			<div className="rounded-4xl p-2.5" style={stripedBorderStyle("#71BBD1")}>
				<div className="relative rounded-3xl flex-1 bg-white">
					<h2 className="px-10 md:px-20 text-xl font-semibold py-4 border-b border-[#F1F0EC]">
						Assess your knowledge
					</h2>
					<div className="px-10 md:px-20 py-6 flex flex-col gap-6">
						<div className="text-3xl">{lo.name}</div>
						<div>{lo.description}</div>
					</div>
				</div>
			</div>

			<ol>
				{questions.map((q, index) => (
					<li
						key={q.id}
						className="p-2.5 rounded-4xl mt-4"
						style={stripedBorderStyle(
							!q.isComplete ? "#D1D5DB" : q.isCorrect ? "#91C7AD" : "#FF928C",
						)}
					>
						<div className="rounded-3xl bg-white p-6 px-10 md:px-20">
							<div className="text-3xl font-semibold">Question {index + 1}</div>
							<div className="text-xl mt-2">{q.text}</div>
							<div className="text-2xl font-semibold mt-6">You answered</div>
							<div className="mt-2 mb-1 text-xl">{q.answerText}</div>
							<div>
								{q.type === "multiple_choice" && q.score === 100 && (
									<div className="flex gap-2.5 items-center">
										<svg
											className="w-8 h-8 fill-none stroke-sage shrink-0"
											viewBox="0 0 32 32"
										>
											<title>check</title>
											<path
												d="M5.62207 15.5636L12.7637 22.9809L26.4977 8.7168"
												strokeWidth="2.66"
												strokeLinecap="round"
												strokeLinejoin="round"
											/>
										</svg>
										<div className="text-xl text-[#828282]">
											{!q.isComplete && (
												<div className="w-8 h-8 border-2 border-gray-300 border-t-blue-600 rounded-full animate-spin" />
											)}
											{q.feedback}
										</div>
									</div>
								)}
								{q.type === "multiple_choice" && q.score === 0 && (
									<div className="flex gap-2 items-center">
										<svg className="w-8 h-8 shrink-0" viewBox="0 0 200 200">
											<title>x</title>
											<path
												className="fill-coral"
												d="M114,100l49-49a9.9,9.9,0,0,0-14-14L100,86,51,37A9.9,9.9,0,0,0,37,51l49,49L37,149a9.9,9.9,0,0,0,14,14l49-49,49,49a9.9,9.9,0,0,0,14-14Z"
											/>
										</svg>
										<div>
											{q.options !== null && q.correctOption !== null ? (
												<div className="text-xl text-[#828282]">
													The correct answer is {q.options[q.correctOption]}
												</div>
											) : null}
											<div className="text-xl text-[#828282]">
												{!q.isComplete && (
													<div className="w-8 h-8 border-2 border-gray-300 border-t-blue-600 rounded-full animate-spin" />
												)}
												{q.feedback}
											</div>
										</div>
									</div>
								)}
								{q.type === "short_answer" && (
									<div className="prose">
										Your score is {q.score}. {q.feedback}
									</div>
								)}
							</div>
						</div>
					</li>
				))}
			</ol>

			<div className="flex justify-center mt-5">
				<Link
					className="flex gap-1 px-2 py-1 bg-black rounded-full text-white"
					to="/title/$slug/progress"
					params={{ slug: titleSlug }}
				>
					Next Up
					<ArrowIcon />
				</Link>
			</div>
		</Layout>
	);
}
