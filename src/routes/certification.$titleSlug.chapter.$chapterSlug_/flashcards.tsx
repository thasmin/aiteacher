import * as Popover from "@radix-ui/react-popover";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { marked } from "marked";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { useFeedback } from "../../components/FeedbackButton";
import FreeBanner from "../../components/FreeBanner";
import Layout from "../../components/Layout";
import { useTRPC } from "../../trpc/react";

export const Route = createFileRoute(
	"/certification/$titleSlug/chapter/$chapterSlug_/flashcards",
)({
	component: RouteComponent,
	loader: async ({
		context: { queryClient, session, trpc },
		params: { titleSlug, chapterSlug },
	}) => {
		if (!session) throw redirect({ href: "/login" });
		await queryClient.ensureQueryData(
			trpc.chapters.flashcards.queryOptions({ titleSlug, chapterSlug }),
		);
		return { session };
	},
});

function RouteComponent() {
	const trpc = useTRPC();
	const { titleSlug, chapterSlug } = Route.useParams();
	const { openFeedback } = useFeedback();

	const flashcardsQuery = useQuery(
		trpc.chapters.flashcards.queryOptions({ titleSlug, chapterSlug }),
	);

	const [currentCardIndex, setCurrentCardIndex] = useState(0);
	const [isFlipped, setIsFlipped] = useState(false);

	const flashcards = flashcardsQuery.data?.flashcards || [];
	const totalCards = flashcards.length;

	const showFreeBanner =
		flashcardsQuery.data &&
		flashcardsQuery.data.chapterNum === 1 &&
		!flashcardsQuery.data.hasPurchase &&
		!flashcardsQuery.data.hasSubscription;

	const handlePrevCard = () => {
		if (isFlipped) setIsFlipped(false);
		setCurrentCardIndex((prev) => Math.max(0, prev - 1));
	};

	const handleNextCard = () => {
		if (isFlipped) setIsFlipped(false);
		setCurrentCardIndex((prev) => Math.min(totalCards - 1, prev + 1));
	};

	const toggleFlip = () => {
		setIsFlipped(!isFlipped);
	};

	return (
		<Layout
			title={flashcardsQuery.data?.chapterName}
			backTo={`/certification/${titleSlug}/progress`}
		>
			{showFreeBanner && <FreeBanner onFeedbackClick={openFeedback} />}

			<div className="h-full flex flex-col gap-4">
				{flashcardsQuery.data?.flashcards &&
				flashcardsQuery.data.flashcards.length === 0 ? (
					<div className="mt-3 px-10 md:px-20">
						No flashcards found for this chapter. Study the chapter content to
						generate flashcards.
					</div>
				) : (
					<>
						<AnimatePresence mode="popLayout">
							{flashcards.length > 0 && (
								<motion.div
									key={currentCardIndex}
									initial={{ opacity: 0, x: 200 }}
									animate={{ opacity: 1, x: 0 }}
									exit={{ x: -200, opacity: 0 }}
									transition={{ duration: 0.3 }}
									className="rounded-4xl overflow-hidden flex-1 bg-white w-full px-4 sm:px-10 md:px-20 pt-6 sm:pt-10 pb-5"
								>
									<button
										type="button"
										className="min-w-full h-full cursor-pointer text-left"
										onClick={toggleFlip}
										onKeyDown={(e) => {
											if (e.key === "Enter" || e.key === " ") toggleFlip();
										}}
									>
										<div className="relative w-full h-52 sm:h-64 md:h-80 perspective-distant">
											<div
												className={`absolute w-full h-full transition-transform duration-500 ease-in-out transform-3d ${isFlipped ? "rotate-y-180" : ""}`}
											>
												<div className="absolute w-full h-full backface-hidden rounded-4xl p-2.5 bg-sky-light shadow-md flex items-center justify-center text-center">
													<div
														className="text-lg font-medium"
														dangerouslySetInnerHTML={{
															__html: marked(
																flashcards[currentCardIndex]?.front,
															),
														}}
													/>
												</div>
												<div className="absolute w-full h-full backface-hidden rotate-y-180 rounded-4xl p-2.5 bg-golden-light shadow-md flex items-center justify-center text-center">
													<div
														className="text-lg"
														dangerouslySetInnerHTML={{
															__html: marked(
																flashcards[currentCardIndex]?.back,
															),
														}}
													/>
												</div>
											</div>
										</div>
									</button>

									{flashcards[currentCardIndex]?.justification && (
										<Popover.Root>
											<Popover.Trigger asChild>
												<button
													type="button"
													className="w-full text-center mt-4 mx-6 text-sm text-gray-500"
												>
													This flashcard was made for you. Click for more info.
												</button>
											</Popover.Trigger>
											<Popover.Portal>
												<Popover.Content side="top" sideOffset={10}>
													<div className="text-center text-sm w-[90vw] max-w-xs sm:max-w-sm md:max-w-lg bg-white rounded-4xl p-4 shadow-lg">
														{flashcards[currentCardIndex].justification}
													</div>
												</Popover.Content>
											</Popover.Portal>
										</Popover.Root>
									)}
									<div className="text-center mt-4 text-sm text-gray-500">
										Click card to flip
									</div>
								</motion.div>
							)}
						</AnimatePresence>

						<div className="flex justify-center mb-8">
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
								<div className="px-1">
									{totalCards > 0
										? `${currentCardIndex + 1} of ${totalCards}`
										: "0 of 0"}
								</div>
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
					</>
				)}
			</div>
		</Layout>
	);
}
