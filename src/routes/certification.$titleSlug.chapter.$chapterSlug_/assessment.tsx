import {
	useMutation,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import * as z from "zod/v4";
import GradingModal from "../../components/GradingModal";
import Layout from "../../components/Layout";
import { useToast } from "../../components/ToastContext";
import { useTRPC } from "../../trpc/react";

export const Route = createFileRoute(
	"/certification/$titleSlug/chapter/$chapterSlug_/assessment",
)({
	component: RouteComponent,
	params: z.object({
		titleSlug: z.string(),
		chapterSlug: z.string(),
	}),
	loader: async ({
		context: { queryClient, trpc, session },
		params: { titleSlug, chapterSlug },
		location,
	}) => {
		if (!session)
			throw redirect({ to: "/login", search: { back: location.pathname } });
		await queryClient.ensureQueryData(
			trpc.chapters.bySlug.queryOptions({ titleSlug, chapterSlug }),
		);
	},
});

function RouteComponent() {
	const trpc = useTRPC();
	const { titleSlug, chapterSlug } = Route.useParams();

	const chapterQuery = useSuspenseQuery(
		trpc.chapters.bySlug.queryOptions({ titleSlug, chapterSlug }),
	);
	const chapter = chapterQuery.data;

	const [answer, setAnswer] = useState("");

	const [showGradingModal, setShowGradingModal] = useState(false);
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const gradeAnswer = useMutation(
		trpc.chapters.gradeAssessment.mutationOptions({
			onMutate: () => setShowGradingModal(true),
			onSuccess: () => {
				if (!chapter) return;
				queryClient.refetchQueries(
					trpc.chapters.bySlug.queryOptions({
						titleSlug: chapter.titleSlug,
						chapterSlug: chapter.chapterSlug,
					}),
				);
				queryClient.refetchQueries(
					trpc.titles.progress.queryOptions({ slug: chapter.titleSlug }),
				);
				navigate({
					to: "/certification/$slug/progress",
					params: { slug: chapter.titleSlug },
				});
			},
		}),
	);

	const gradeNonAnswer = () => {
		gradeAnswer.mutate({
			chapterId: chapter.chapterId,
			answer: "I don't have any knowledge about this topic.",
		});
	};

	const toast = useToast();
	const handleCheckAnswer = () => {
		if (answer.trim() === "") {
			toast.show("Please provide an answer.", { type: "error" });
			return;
		}
		gradeAnswer.mutate({ chapterId: chapter.chapterId, answer });
	};

	return (
		<Layout
			title={
				<h2 className="text-center">
					<div className="font-semibold text-base">
						Chapter {chapter.chapterNum}
					</div>
					<div className="font-semibold text-2xl">
						{chapter.chapterName} - Personalized Lesson
					</div>
				</h2>
			}
		>
			<div className="h-full flex flex-col justify-center items-center p-4">
				<div className="w-full max-w-4xl flex flex-col items-end">
					<div className="rounded-4xl p-2.5 flex flex-col px-3 md:px-6 pt-5 pb-10 gap-6 bg-white border border-[#EAEAEA] shadow-slight">
						<GradingModal show={showGradingModal} />
						<div>
							<div className="py-2 text-2xl font-semibold">
								{chapter.question}
							</div>
							<div className="py-2 text-sm text-gray-500">
								If you don't have an answer,{" "}
								<button
									type="button"
									className="border rounded-full bg-gray-500 text-white p-1"
									onClick={gradeNonAnswer}
								>
									click this button
								</button>{" "}
								to learn everything you need to know.
							</div>
						</div>
						<textarea
							data-testid="assessment-answer"
							className="p-4 bg-[#F9F9F9] min-h-[200px] rounded-2xl placeholder:text-sm placeholder:font-light"
							placeholder="Let's find out what you know and what you need to learn. Providing complete answers will help us understand your knowledge and identify areas where you need to focus your study."
							value={answer}
							onChange={(e) => setAnswer(e.target.value)}
						/>
					</div>

					<button
						type="button"
						data-testid="assessment-check-answer"
						className="mt-6 flex items-center gap-1 px-8 py-3 bg-[#009AFF] rounded-full text-white text-sm"
						disabled={gradeAnswer.isPending}
						onClick={handleCheckAnswer}
					>
						Check Answer
						<svg width="16" height="17" viewBox="0 0 16 17" fill="none">
							<path
								d="M6.67 5.16L10 8.5L6.67 11.83"
								stroke="white"
								strokeWidth="1.33"
								strokeLinecap="round"
								strokeLinejoin="round"
							/>
						</svg>
					</button>
				</div>
			</div>
		</Layout>
	);
}
