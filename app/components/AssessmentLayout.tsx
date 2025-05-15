import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { z } from "zod";
import { ArrowIcon } from "../lib/icons";
import createChapterAssessment from "../lib/openai/generateChapterAssessment";
import { chapterQueryOptions, progressQueryOptions } from "../lib/queries";
import GradingModal from "./GradingModal";

const gradeAnswerFn = createServerFn({ method: "POST" })
	.validator(z.object({ chapterId: z.number(), answer: z.string() }))
	.handler(async ({ data: { chapterId, answer } }) => {
		await createChapterAssessment(chapterId, answer);
	});

interface Props {
	chapter: {
		chapterId: number;
		chapterNum: number;
		chapterName: string;
		chapterSlug: string;
		titleSlug: string;
		question: string;
	};
}
const AssessmentLayout: React.FC<Props> = ({ chapter }) => {
	const [answer, setAnswer] = useState("");

	const [showGradingModal, setShowGradingModal] = useState(false);
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const gradeAnswer = useMutation({
		mutationFn: useServerFn(gradeAnswerFn),
		onSuccess: () => {
			if (!chapter) return;
			queryClient.refetchQueries(
				chapterQueryOptions(chapter.titleSlug, chapter.chapterSlug),
			);
			queryClient.refetchQueries(progressQueryOptions(chapter.titleSlug));
			navigate({
				to: "/title/$slug/progress",
				params: { slug: chapter.titleSlug },
			});
		},
	});
	const handleCheckAnswer = () => {
		setShowGradingModal(true);
		gradeAnswer.mutate({
			data: { chapterId: chapter.chapterId, answer },
		});
	};

	return (
		<div className="rounded-4xl bg-white flex flex-col p-20 pt-5 gap-6 relative">
			<GradingModal show={showGradingModal} />
			<div className="text-xl font-bold tracking-tight">
				Assess your knowledge
			</div>
			<div className="py-6 prose text-2xl">{chapter.question}</div>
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
	);
};

export default AssessmentLayout;
