import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import clsx from "clsx";
import { marked } from "marked";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import * as z from "zod/v4";
import { notifyBugsnag } from "../../postgres/utils";
import { useAnalyticsEvent } from "../hooks/useAnalyticsEvent";
import { useTRPC } from "../trpc/react";
import AskQuestion from "./AskQuestion";
import GradingModal from "./GradingModal";
import Layout from "./Layout";
import LoadingLessonModal from "./LoadingLessonModal";
import LoadingModal from "./LoadingModal";
import { useToast } from "./ToastContext";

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

type LessonQuizPageProps =
	| {
			mode: "lesson";
			titleSlug: string;
			chapterSlug: string;
			loSlug: string;
	  }
	| {
			mode: "review";
			titleSlug: string;
			chapterSlug: string;
	  };

export default function LessonQuizPage(props: LessonQuizPageProps) {
	const trpc = useTRPC();
	const { titleSlug, chapterSlug } = props;
	const isReviewMode = props.mode === "review";
	const loSlug = props.mode === "lesson" ? props.loSlug : undefined;

	// State for lesson loading
	const [hasLesson, setHasLesson] = useState(false);

	// Query based on mode
	const loQuery = useQuery(
		trpc.los.questions.queryOptions(
			{
				titleSlug,
				chapterSlug,
				loSlug: props.mode === "lesson" ? props.loSlug : "",
			},
			{
				retry: (_failureCount, error) => error.data?.httpStatus !== 404,
				refetchInterval: hasLesson ? false : 2000,
				enabled: props.mode === "lesson",
			},
		),
	);

	const reviewQuery = useQuery(
		trpc.chapters.getReviewQuestions.queryOptions(
			{ titleSlug, chapterSlug },
			{
				retry: (_failureCount, error) => error.data?.httpStatus !== 404,
				enabled: props.mode === "review",
			},
		),
	);

	// Unified data access
	const isLoading = isReviewMode ? reviewQuery.isLoading : loQuery.isLoading;
	const lesson = isReviewMode
		? reviewQuery.data?.lesson
		: loQuery.data?.lo.lesson;
	const questions = isReviewMode
		? reviewQuery.data?.questions
		: loQuery.data?.questions;
	const title = isReviewMode
		? reviewQuery.data
			? `Chapter ${reviewQuery.data.chapter.num} ${reviewQuery.data.chapter.name} Review`
			: undefined
		: loQuery.data?.lo?.name;

	// Update hasLesson state for lesson mode
	useEffect(() => {
		if (isReviewMode) return;
		if (!loQuery.data?.lo.lesson) return;
		if (loQuery.data.lo.lesson.length > 0) setHasLesson(true);
	}, [loQuery.data, isReviewMode]);

	// Storage key based on mode
	const storageKey = isReviewMode
		? `chapter-review-answers-${cyrb53(`${titleSlug}-${chapterSlug}`)}`
		: loSlug
			? `answers-${cyrb53(`${titleSlug}-${chapterSlug}-${loSlug}`)}`
			: "";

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
				// Navigate based on mode
				if (isReviewMode) {
					router.navigate({
						to: "/certification/$titleSlug/chapter/$chapterSlug/review-feedback",
						params: { titleSlug, chapterSlug },
					});
				} else if (loSlug) {
					router.navigate({
						to: "/certification/$titleSlug/chapter/$chapterSlug/feedback/$loSlug",
						params: { titleSlug, chapterSlug, loSlug },
					});
				}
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

		// Track answer submission
		analytics.track({
			eventType: "answers_submitted",
			metadata: {
				titleSlug,
				chapterSlug,
				loSlug: loSlug ?? null,
				isReview: isReviewMode,
				questionCount: questions.length,
				answeredCount: answers.filter((a) => a !== "").length,
			},
		});

		answerMutation.mutate(
			answers.map((answer, index) => ({
				questionId: questions[index].id,
				answer,
			})),
		);
	};

	const [currentCardIndex, setCurrentCardIndex] = useState(0);
	const totalCards = questions ? questions.length + 1 : 1; // +1 for the lesson card

	// Analytics tracking
	const analytics = useAnalyticsEvent();

	// Track when lesson is viewed
	useEffect(() => {
		if (currentCardIndex === 0 && lesson && lesson.length > 0) {
			analytics.track({
				eventType: "lesson_viewed",
				metadata: {
					titleSlug,
					chapterSlug,
					loSlug: loSlug ?? null,
					isReview: isReviewMode,
				},
			});
		}
	}, [
		currentCardIndex,
		lesson,
		titleSlug,
		chapterSlug,
		loSlug,
		isReviewMode,
		analytics.track,
	]);

	// Track lesson scrolling
	useEffect(() => {
		if (currentCardIndex !== 0) return; // Only track on lesson card

		let scrollTimeout: NodeJS.Timeout;
		const handleScroll = () => {
			clearTimeout(scrollTimeout);
			scrollTimeout = setTimeout(() => {
				const scrollPercentage =
					(window.scrollY /
						(document.documentElement.scrollHeight - window.innerHeight)) *
					100;

				if (scrollPercentage > 25) {
					// Only track if scrolled more than 25%
					analytics.track({
						eventType: "lesson_scrolled",
						metadata: {
							titleSlug,
							chapterSlug,
							loSlug: loSlug ?? null,
							isReview: isReviewMode,
							scrollPercentage: Math.round(scrollPercentage),
						},
					});
				}
			}, 1000); // Debounce for 1 second
		};

		window.addEventListener("scroll", handleScroll);
		return () => {
			window.removeEventListener("scroll", handleScroll);
			clearTimeout(scrollTimeout);
		};
	}, [
		currentCardIndex,
		titleSlug,
		chapterSlug,
		loSlug,
		isReviewMode,
		analytics.track,
	]);

	const handlePrevCard = () => {
		const newIndex = Math.max(0, currentCardIndex - 1);
		setCurrentCardIndex(newIndex);
		window.scrollTo({ top: 0, behavior: "smooth" });

		// Track navigation
		analytics.track({
			eventType: "question_navigated",
			metadata: {
				titleSlug,
				chapterSlug,
				loSlug: loSlug ?? null,
				isReview: isReviewMode,
				direction: "previous",
				fromCard: currentCardIndex,
				toCard: newIndex,
			},
		});
	};

	const handleNextCard = () => {
		const newIndex = Math.min(totalCards - 1, currentCardIndex + 1);
		setCurrentCardIndex(newIndex);
		window.scrollTo({ top: 0, behavior: "smooth" });

		// Track navigation
		analytics.track({
			eventType: "question_navigated",
			metadata: {
				titleSlug,
				chapterSlug,
				loSlug: loSlug ?? null,
				isReview: isReviewMode,
				direction: "next",
				fromCard: currentCardIndex,
				toCard: newIndex,
			},
		});
	};

	const handleAnswer = (index: number, answer: string) => {
		const update = [...answers];
		update[index] = answer;
		setAnswers(update);
		window.sessionStorage.setItem(storageKey, JSON.stringify(update));

		// Track answer selection
		analytics.track({
			eventType: "answer_selected",
			metadata: {
				titleSlug,
				chapterSlug,
				loSlug: loSlug ?? null,
				isReview: isReviewMode,
				questionIndex: index,
				questionId: questions?.[index]?.id,
			},
		});
	};

	const handleJumpToLesson = () => {
		setCurrentCardIndex(0);
		window.scrollTo({ top: 0, behavior: "smooth" });
	};

	const handleJumpToFirstUnanswered = () => {
		if (!questions) return;
		// Find first unanswered question (check all question indices)
		for (let i = 0; i < questions.length; i++) {
			if (!answers[i] || answers[i] === "") {
				// +1 because card 0 is the lesson
				setCurrentCardIndex(i + 1);
				window.scrollTo({ top: 0, behavior: "smooth" });
				return;
			}
		}
	};

	// Error/not found states
	const notFound =
		!isLoading && (isReviewMode ? !reviewQuery.data : !loQuery.data);
	const notFoundMessage = isReviewMode
		? "Chapter review not found"
		: "Lesson not found";

	return (
		<Layout
			title={
				isReviewMode && reviewQuery.data ? (
					<div className="text-center">
						Chapter {reviewQuery.data.chapter.num}
						<span className="inline-block w-2 md:w-4" />
						<span className="font-semibold">
							{reviewQuery.data.chapter.name} Review
						</span>
					</div>
				) : (
					title
				)
			}
		>
			<GradingModal show={showGradingModal} />
			{isReviewMode ? (
				<LoadingModal show={isLoading} />
			) : (
				<LoadingLessonModal show={isLoading} />
			)}

			{notFound && (
				<div className="p-8 rounded-3xl border border-[#EAEAEA] bg-white text-center shadow-slight">
					<p className="text-lg text-[#373E43]">{notFoundMessage}</p>
					{isReviewMode && (
						<Link
							to="/certification/$titleSlug/chapter/$chapterSlug"
							params={{ titleSlug, chapterSlug }}
							className="mt-4 inline-block px-6 py-3 text-white rounded-3xl font-semibold bg-[#009AFF] hover:bg-[#008DE9] transition-colors"
						>
							Go to Chapter
						</Link>
					)}
				</div>
			)}

			{questions !== undefined && (
				<div>
					<div className="h-full flex flex-col gap-6 rounded-3xl border border-[#EAEAEA] bg-white shadow-slight">
						<ul className="flex">
							<AnimatePresence mode="popLayout">
								{currentCardIndex === 0 && (
									<motion.li
										initial={{ opacity: 0, x: 200 }}
										animate={{ opacity: 1, x: 0 }}
										exit={{ x: -200, opacity: 0 }}
										transition={{ duration: 0.3 }}
										className="flex-1 w-full relative"
									>
										{!isReviewMode && (lesson ?? "") === "" && (
											<div className="text-[#373E43] text-center mt-8">
												<div className="animate-spin border-t-2 border-[#EAEAEA] rounded-full w-6 h-6 mx-auto" />
												<div className="mt-2">Loading lesson...</div>
											</div>
										)}
										<div
											className="p-8 prose max-w-full prose-hr:my-8 prose-headings:text-[#001726] prose-p:text-[#373E43] prose-strong:text-[#001726] prose-ul:text-[#373E43] prose-ol:text-[#373E43]"
											dangerouslySetInnerHTML={{
												__html: marked(lesson ?? "") as string,
											}}
										/>
										{/* Jump to first unanswered button - only show on lesson when questions have been answered */}
										{questions &&
											questions.length > 0 &&
											answers.filter((a) => a !== "").length > 0 &&
											answers.filter((a) => a !== "").length <
												questions.length && (
												<div className="sticky bottom-0 left-0 right-0 flex justify-center pb-4 pt-8">
													<button
														type="button"
														onClick={handleJumpToFirstUnanswered}
														className="px-6 py-3 bg-[#009AFF] rounded-full text-white font-semibold hover:bg-[#008DE9] transition-colors shadow-lg flex items-center gap-2"
														data-testid="jump-to-unanswered"
													>
														<span>Jump Back</span>
													</button>
												</div>
											)}
									</motion.li>
								)}
								{currentCardIndex > 0 && (
									<motion.li
										key={currentCardIndex}
										initial={{ opacity: 0, x: 200 }}
										animate={{ opacity: 1, x: 0 }}
										exit={{ x: -200, opacity: 0 }}
										transition={{ duration: 0.3 }}
										className="flex-1 w-full"
									>
										<div className="min-w-full h-full">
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
					</div>
					<div className="flex justify-center mt-4 gap-3">
						{/* Jump to lesson button - only show when not on lesson */}
						{currentCardIndex > 0 && (
							<button
								type="button"
								onClick={handleJumpToLesson}
								className="px-4 py-2 bg-[#001726] rounded-full text-white font-medium hover:bg-[#002A3E] transition-colors flex items-center gap-2"
								data-testid="jump-to-lesson"
							>
								<svg width="16" height="16" viewBox="0 0 16 16" fill="none">
									<path
										d="M2 4.5C2 3.67 2.67 3 3.5 3H6.5C7.33 3 8 3.67 8 4.5V11.5C8 12.33 7.33 13 6.5 13H3.5C2.67 13 2 12.33 2 11.5V4.5Z"
										stroke="white"
										strokeWidth="1.5"
										strokeLinecap="round"
									/>
									<path
										d="M8 4.5C8 3.67 8.67 3 9.5 3H12.5C13.33 3 14 3.67 14 4.5V11.5C14 12.33 13.33 13 12.5 13H9.5C8.67 13 8 12.33 8 11.5V4.5Z"
										stroke="white"
										strokeWidth="1.5"
										strokeLinecap="round"
									/>
								</svg>
								<span className="hidden sm:inline">Lesson</span>
							</button>
						)}

						{/* Main navigation controls */}
						<div className="flex items-center gap-0.5 px-4 py-2 bg-[#001726] rounded-full text-white font-medium">
							<button
								type="button"
								data-testid="lesson-prev-button"
								onClick={handlePrevCard}
								disabled={currentCardIndex <= 0}
								className="p-1 disabled:opacity-50 hover:bg-white/10 rounded-full transition-colors"
							>
								<svg width="16" height="17" viewBox="0 0 16 17" fill="none">
									<path
										d="M9.33 11.83L6 8.5L9.33 5.17"
										stroke="white"
										strokeWidth="1.33"
										strokeLinecap="round"
										strokeLinejoin="round"
									/>
								</svg>
							</button>
							<button
								type="button"
								data-testid="lesson-check-answers"
								onClick={handleCheckAnswers}
								disabled={
									answers.filter((a) => a !== "").length !== questions.length
								}
								className={clsx(
									currentCardIndex === totalCards - 1 && "disabled:opacity-50",
								)}
							>
								{currentCardIndex < totalCards - 1
									? `${currentCardIndex + 1} of ${totalCards}`
									: "Check answers"}
							</button>
							<button
								type="button"
								data-testid="lesson-next-button"
								onClick={handleNextCard}
								disabled={currentCardIndex >= totalCards - 1}
								className="p-1 disabled:opacity-50 hover:bg-white/10 rounded-full transition-colors"
							>
								<svg width="16" height="17" viewBox="0 0 16 17" fill="none">
									<path
										d="M6.66 5.16L10 8.51L6.66 11.83"
										stroke="white"
										strokeWidth="1.33"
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
