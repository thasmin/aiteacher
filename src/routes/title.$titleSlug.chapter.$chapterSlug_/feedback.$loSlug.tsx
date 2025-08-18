import { useShape } from "@electric-sql/react";
import { useQuery } from "@tanstack/react-query";
import {
	ClientOnly,
	createFileRoute,
	Link,
	redirect,
} from "@tanstack/react-router";
import z from "zod";
import Layout from "../../components/Layout";
import LoadingModal from "../../components/LoadingModal";
import { stripedBorderStyle } from "../../lib/clientUtils";
import { ArrowIcon } from "../../lib/icons";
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
			queryClient.ensureQueryData(
				trpc.los.getFeedbackStatus.queryOptions({
					titleSlug,
					chapterSlug,
					loSlug,
				}),
			),
		]);
		// Don't pre-load answers - we'll use the new getFeedbackStatus endpoint
		return { session, titleSlug, chapterSlug };
	},
});

interface Question {
	id: number;
	text: string;
	type: "short_answer" | "multiple_choice";
	options: string[] | null;
	correctOption: number | null;
}

interface Answer {
	answer_text: string | null;
	feedback: string | null;
	id: number;
	is_complete: boolean;
	is_correct: boolean;
	question_id: number;
	score: number | null;
	selected_option: number;
	user_id: string;
}

interface QuestionListProps {
	questions: Question[];
	titleSlug: string;
	chapterSlug: string;
	loSlug: string;
}
const QuestionsList = ({
	questions,
	titleSlug,
	chapterSlug,
	loSlug,
}: QuestionListProps) => {
	const url = `/api/electric/feedback/${titleSlug}/${chapterSlug}/${loSlug}`;
	const { data, error, isLoading } = useShape({ url });

	if (error) {
		console.error("Failed to fetch feedback data:", error);
		return <div>Failed to load feedback. Please try again.</div>;
	}

	if (isLoading || !data) {
		return (
			<div className="w-8 h-8 border-2 border-gray-300 border-t-blue-600 rounded-full animate-spin" />
		);
	}

	const answers = data as unknown as Answer[];

	return (
		<ol>
			{questions.map((q, index) => {
				const a = answers.find((a) => a.question_id === q.id);
				if (!a) return null;
				const answerText =
					q.type === "short_answer"
						? a.answer_text
						: (q.options?.[a.selected_option ?? 0] ?? "");
				return (
					<li
						key={q.id}
						className="p-2.5 rounded-4xl mt-4"
						style={stripedBorderStyle(
							!a.is_complete ? "#D1D5DB" : a.is_correct ? "#91C7AD" : "#FF928C",
						)}
					>
						<div className="rounded-3xl bg-white p-6 px-10 md:px-20">
							<div className="text-3xl font-semibold">Question {index + 1}</div>
							<div className="text-xl mt-2">{q.text}</div>
							<div className="text-2xl font-semibold mt-6">You answered</div>
							<div className="mt-2 mb-1 text-xl">{answerText}</div>
							<div>
								{q.type === "multiple_choice" && a.is_correct && (
									<div className="flex gap-2 items-center">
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
										{!a.is_complete && (
											<div className="w-8 h-8 border-2 border-gray-300 border-t-blue-600 rounded-full animate-spin" />
										)}
										<div className="text-xl text-[#828282]">{a.feedback}</div>
									</div>
								)}
								{q.type === "multiple_choice" && !a.is_correct && (
									<div className="flex gap-2 items-center">
										<svg className="w-8 h-8 shrink-0" viewBox="0 0 200 200">
											<title>x</title>
											<path
												className="fill-coral"
												d="M114,100l49-49a9.9,9.9,0,0,0-14-14L100,86,51,37A9.9,9.9,0,0,0,37,51l49,49L37,149a9.9,9.9,0,0,0,14,14l49-49,49,49a9.9,9.9,0,0,0,14-14Z"
											/>
										</svg>
										<div className="flex gap-2 items-center">
											{!a.is_complete && (
												<div className="w-8 h-8 border-2 border-gray-300 border-t-blue-600 rounded-full animate-spin" />
											)}
											<div>
												{q.options !== null && q.correctOption !== null ? (
													<div className="text-xl text-[#828282]">
														The correct answer is: {q.options[q.correctOption]}.
													</div>
												) : null}
												<div className="text-xl text-[#828282]">
													{a.feedback}
												</div>
											</div>
										</div>
									</div>
								)}
								{q.type === "short_answer" && (
									<div className="prose">
										Your score is {a.score}. {a.feedback}
									</div>
								)}
							</div>
						</div>
					</li>
				);
			})}
		</ol>
	);
};

function RouteComponent() {
	const trpc = useTRPC();
	const { titleSlug, chapterSlug, loSlug } = Route.useParams();

	const titleQuery = useQuery(
		trpc.chapters.bySlug.queryOptions({ titleSlug, chapterSlug }),
	);
	const feedbackQuery = useQuery(
		trpc.los.getFeedbackStatus.queryOptions({ titleSlug, chapterSlug, loSlug }),
	);

	if (!feedbackQuery.data)
		return (
			<Layout>
				<LoadingModal show={true} />
			</Layout>
		);

	const { questions, lo } = feedbackQuery.data;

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

			<ClientOnly>
				<QuestionsList
					questions={questions}
					titleSlug={titleSlug}
					chapterSlug={chapterSlug}
					loSlug={loSlug}
				/>
			</ClientOnly>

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
