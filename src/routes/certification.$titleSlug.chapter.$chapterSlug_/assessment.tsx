import {
	useMutation,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import z from "zod";
import GradingModal from "../../components/GradingModal";
import Layout from "../../components/Layout";
import { useToast } from "../../components/ToastContext";
import { stripedBorderStyle } from "../../lib/clientUtils";
import { ArrowIcon } from "../../lib/icons";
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
			title={`Chapter ${chapter.chapterNum}: ${chapter.chapterName} - Assessment`}
		>
			<div className="h-full flex flex-col justify-center items-center p-4">
				<div className="w-full max-w-4xl">
					<div
						className="rounded-4xl p-2.5"
						style={stripedBorderStyle("#71BBD1")}
					>
						<div className="relative rounded-3xl bg-white flex flex-col px-10 md:px-20 pt-5 pb-10 gap-6">
							<GradingModal show={showGradingModal} />
							<h2 className="text-xl font-bold tracking-tight">
								Assess your knowledge
							</h2>
							<div>
								<div className="py-2 prose text-2xl">{chapter.question}</div>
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
								className="p-4 bg-[#F9F9F9] min-h-[200px] rounded-2xl"
								placeholder="Let's find out what you know and what you need to learn. Providing complete answers will help us understand your knowledge and identify areas where you need to focus your study."
								value={answer}
								onChange={(e) => setAnswer(e.target.value)}
							/>
							<button
								type="button"
								className="absolute -bottom-5 right-10 px-5 py-1 mx-15 text-white bg-black rounded-full text-center text-xl flex gap-2 items-center justify-center"
								disabled={gradeAnswer.isPending}
								onClick={handleCheckAnswer}
							>
								Check Answer
								<ArrowIcon />
							</button>
						</div>
					</div>
				</div>
			</div>
		</Layout>
	);
}
