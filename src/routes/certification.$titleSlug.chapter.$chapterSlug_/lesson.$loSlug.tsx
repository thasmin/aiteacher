import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	createFileRoute,
	Link,
	redirect,
	useRouter,
} from "@tanstack/react-router";
import { marked } from "marked";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import z from "zod";
import { notifyBugsnag } from "../../../postgres/utils";
import AskQuestion from "../../components/AskQuestion";
import GradingModal from "../../components/GradingModal";
import Layout from "../../components/Layout";
import LoadingLessonModal from "../../components/LoadingLessonModal";
import { useToast } from "../../components/ToastContext";
import { stripedBorderStyle } from "../../lib/clientUtils";
import { useTRPC } from "../../trpc/react";

export const Route = createFileRoute(
	"/certification/$titleSlug/chapter/$chapterSlug_/lesson/$loSlug",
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
		await queryClient.ensureQueryData(
			trpc.los.questions.queryOptions(
				{ titleSlug, chapterSlug, loSlug },
				{ staleTime: 0 },
			),
		);
	},
});

// hash function from https://stackoverflow.com/a/52171480
const cyrb53 = (str: string, seed = 0) => {
	let h1 = 0xdeadbeef ^ seed;
	let h2 = 0x41c6ce57 ^ seed;
	for (let i = 0, ch: number; i < str.length; i++) {
		ch = str.charCodeAt(i);
		h1 = Math.imul(h1 ^ ch, 2654435761);
		h2 = Math.imul(h2 ^ ch, 1597334677);
	}
	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
	h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
	h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
	return 4294967296 * (2097151 & h2) + (h1 >>> 0);
};

const answersSchema = z.array(z.string());

function RouteComponent() {
	const trpc = useTRPC();
	const { titleSlug, chapterSlug, loSlug } = Route.useParams();
	const [hasLesson, setHasLesson] = useState(false);
	const loQuery = useQuery(
		trpc.los.questions.queryOptions(
			{ titleSlug, chapterSlug, loSlug },
			{
				retry: (_failureCount, error) => error.data?.httpStatus !== 404,
				refetchInterval: hasLesson ? false : 2000,
			},
		),
	);
	useEffect(() => {
		if (!loQuery.data?.lo.lesson) return;
		if (loQuery.data.lo.lesson.length > 0) setHasLesson(true);
	}, [loQuery.data]);
	const isPersonalized = loQuery.data?.isPersonalized;
	const lo = loQuery.data?.lo;
	const questions = loQuery.data?.questions;

	const storageKey = `answers-${cyrb53(`${titleSlug}-${chapterSlug}-${loSlug}`)}`;
	const [answers, setAnswers] = useState<string[]>([]);
	useEffect(() => {
		try {
			const answersStr = window.sessionStorage.getItem(storageKey);
			if (!answersStr) return;
			const answers = answersSchema.safeParse(JSON.parse(answersStr));
			if (!answers.success) return;
			setAnswers(answers.data);
		} catch (error) {
			notifyBugsnag(
				`Error parsing answers from session storage: ${window.sessionStorage.getItem(storageKey)}`,
				error,
			);
		}
	}, [storageKey]);

	const [showGradingModal, setShowGradingModal] = useState(false);
	const toast = useToast();
	const router = useRouter();
	const queryClient = useQueryClient();
	const answerMutation = useMutation({
		...trpc.los.submitAnswersForStreaming.mutationOptions({
			onMutate: () => setShowGradingModal(true),
			onSuccess: () => {
				setShowGradingModal(false);
				queryClient.invalidateQueries(
					trpc.titles.progress.queryOptions({ slug: titleSlug }),
				);
				router.navigate({
					to: "/certification/$titleSlug/chapter/$chapterSlug/feedback/$loSlug",
					params: { titleSlug, chapterSlug, loSlug },
				});
			},
			onError: (error) => {
				setShowGradingModal(false);
				notifyBugsnag(`Error submitting answers: ${error.message}`);
				toast.show("There was an error submitting your answers.", {
					type: "error",
				});
			},
		}),
	});
	const handleCheckAnswers = async () => {
		if (!questions) return;
		window.sessionStorage.removeItem(storageKey);
		answerMutation.mutate(
			answers.map((answer, index) => ({
				questionId: questions[index].id,
				answer,
			})),
		);
	};

	const [currentCardIndex, setCurrentCardIndex] = useState(0);
	const totalCards = questions ? questions.length + 1 : 1; // +1 for the lesson card

	const handlePrevCard = () => {
		setCurrentCardIndex((prev) => Math.max(0, prev - 1));
		window.scrollTo({ top: 0, behavior: "smooth" });
	};

	const handleNextCard = () => {
		setCurrentCardIndex((prev) => Math.min(totalCards - 1, prev + 1));
		window.scrollTo({ top: 0, behavior: "smooth" });
	};

	const handleAnswer = (index: number, answer: string) => {
		const update = [...answers];
		update[index] = answer;
		setAnswers(update);
		window.sessionStorage.setItem(storageKey, JSON.stringify(update));
	};

	return (
		<Layout title={lo?.name}>
			<GradingModal show={showGradingModal} />
			<LoadingLessonModal show={loQuery.isLoading} />

			{!loQuery.isLoading && !lo && (
				<div className="flex items-center justify-center h-full">
					<p className="text-lg text-gray-500">Lesson not found</p>
				</div>
			)}

			{lo && questions !== undefined && (
				<div className="h-full flex flex-col gap-4">
					<ul className="flex">
						<AnimatePresence mode="popLayout">
							{currentCardIndex === 0 && (
								<motion.li
									initial={{ opacity: 0, x: 200 }}
									animate={{ opacity: 1, x: 0 }}
									exit={{ x: -200, opacity: 0 }}
									transition={{ duration: 0.3 }}
									className="rounded-4xl overflow-hidden flex-1 w-full p-2.5"
									style={stripedBorderStyle("#71BBD1")}
								>
									<div className="rounded-3xl overflow-hidden bg-white min-w-full h-full">
										<div className="min-w-full h-full overflow-scroll">
											<h2 className="text-xl font-bold px-10 md:px-20 py-4 border-b border-[#F1F0EC]">
												Assess your knowledge
											</h2>
											{!isPersonalized && (
												<div className="px-10 md:px-20 py-4 border-b border-[#F1F0EC] flex flex-col items-start gap-2">
													<div>
														Would you like a personalized lesson based on your
														knowledge gap?
													</div>
													<Link
														to="/certification/$titleSlug/chapter/$chapterSlug/assessment"
														params={{ titleSlug, chapterSlug }}
														className="px-4 py-2 text-white rounded-lg font-semibold bg-sky-dark hover:bg-sky transition-colors"
													>
														Get a personalized lesson
													</Link>
												</div>
											)}
											{(lo.lesson ?? "") === "" && (
												<div className="text-gray-500 text-center mt-5">
													<div className="animate-spin border-t-2 border-gray-200 rounded-full w-6 h-6 mx-auto" />
													Loading lesson...
												</div>
											)}
											<div
												className="prose max-w-full px-10 md:px-20 py-4 prose-hr:my-8"
												dangerouslySetInnerHTML={{
													__html: marked(lo.lesson ?? "") as string,
												}}
											/>
										</div>
									</div>
								</motion.li>
							)}
							{currentCardIndex > 0 && (
								<motion.li
									key={currentCardIndex}
									initial={{ opacity: 0, x: 200 }}
									animate={{ opacity: 1, x: 0 }}
									exit={{ x: -200, opacity: 0 }}
									transition={{ duration: 0.3 }}
									className="rounded-4xl overflow-hidden flex-1 w-full p-2.5"
									style={stripedBorderStyle("#71BBD1")}
								>
									<div className="rounded-3xl overflow-hidden bg-white min-w-full h-full">
										<AskQuestion
											index={currentCardIndex - 1}
											question={questions[currentCardIndex - 1]}
											answer={answers[currentCardIndex - 1] ?? ""}
											onAnswer={(a) => handleAnswer(currentCardIndex - 1, a)}
										/>
									</div>
								</motion.li>
							)}
						</AnimatePresence>
					</ul>
					<div className="flex justify-center">
						<div className="flex items-center gap-1 px-2 py-1 bg-black rounded-full text-white tracking-tighter">
							<button
								type="button"
								onClick={handlePrevCard}
								disabled={currentCardIndex <= 0}
								className="disabled:opacity-50"
							>
								<svg
									className="w-6 h-6 fill-none -scale-x-100"
									viewBox="0 0 25 26"
								>
									<title>left arrow</title>
									<path
										d="M14.1128 6.30966L20.5311 13.5381M20.5311 13.5381L13.6242 20.3011M20.5311 13.5381L4.54086 12.9797"
										stroke="white"
										strokeWidth="2"
										strokeLinecap="round"
										strokeLinejoin="round"
									/>
								</svg>
							</button>
							<button
								type="button"
								onClick={handleCheckAnswers}
								disabled={
									answers.filter((a) => a !== "").length !== questions.length
								}
								className={
									currentCardIndex >= totalCards - 1
										? "px-1 disabled:opacity-50"
										: "px-1 "
								}
							>
								{currentCardIndex < totalCards - 1
									? `${currentCardIndex + 1} of ${totalCards}`
									: "Check answers"}
							</button>
							<button
								type="button"
								onClick={handleNextCard}
								disabled={currentCardIndex >= totalCards - 1}
								className="disabled:opacity-50"
							>
								<svg className="w-6 h-6 fill-none" viewBox="0 0 25 26">
									<title>right arrow</title>
									<path
										d="M14.1128 6.30966L20.5311 13.5381M20.5311 13.5381L13.6242 20.3011M20.5311 13.5381L4.54086 12.9797"
										stroke="white"
										strokeWidth="2"
										strokeLinecap="round"
										strokeLinejoin="round"
									/>
								</svg>
							</button>
						</div>
					</div>
				</div>
			)}
		</Layout>
	);
}
