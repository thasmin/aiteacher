import { useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import Layout from "../../components/Layout";
import { useTRPC } from "../../trpc/react";

export const Route = createFileRoute(
	"/title/$titleSlug/chapter/$chapterSlug_/flashcards",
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

	const flashcardsQuery = useQuery(
		trpc.chapters.flashcards.queryOptions({ titleSlug, chapterSlug }),
	);

	const [currentCardIndex, setCurrentCardIndex] = useState(0);
	const [isFlipped, setIsFlipped] = useState(false);

	const flashcards = flashcardsQuery.data?.flashcards || [];
	const totalCards = flashcards.length;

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
		<Layout title={flashcardsQuery.data?.chapterName}>
			<div className="h-full flex flex-col gap-4">
				<div className="px-10 md:px-20 py-4">
					<h1 className="text-2xl font-bold">
						{flashcardsQuery.data?.titleName}
					</h1>
				</div>

				{flashcardsQuery.data?.flashcards &&
				flashcardsQuery.data.flashcards.length === 0 ? (
					<div className="mt-3 px-10 md:px-20">
						No flashcards found for this chapter. Study the chapter content to
						generate flashcards.
					</div>
				) : (
					<>
						<ul className="flex">
							<AnimatePresence mode="popLayout">
								{flashcards.length > 0 && (
									<motion.li
										key={currentCardIndex}
										initial={{ opacity: 0, x: 200 }}
										animate={{ opacity: 1, x: 0 }}
										exit={{ x: -200, opacity: 0 }}
										transition={{ duration: 0.3 }}
										className="rounded-4xl overflow-hidden flex-1 bg-white w-full"
									>
										<button
											type="button"
											className="min-w-full h-full px-10 md:px-20 py-10 cursor-pointer text-left"
											onClick={toggleFlip}
											onKeyDown={(e) => {
												if (e.key === "Enter" || e.key === " ") {
													toggleFlip();
												}
											}}
										>
											<div className="relative w-full h-64 md:h-80 perspective-distant">
												<div
													className={`absolute w-full h-full rounded-4xl transition-transform duration-500 ease-in-out transform-3d ${isFlipped ? "rotate-y-180" : ""}`}
												>
													<div className="absolute w-full h-full backface-hidden rounded-4xl bg-blue-50 border border-gray-200 shadow-md flex items-center justify-center p-6 text-center">
														<div className="text-lg font-medium">
															{flashcards[currentCardIndex]?.front}
														</div>
													</div>
													<div className="absolute w-full h-full backface-hidden rotate-y-180 rounded-4xl bg-amber-50 border border-gray-200 shadow-md flex items-center justify-center p-6 text-center">
														<div className="text-lg">
															{flashcards[currentCardIndex]?.back}
														</div>
													</div>
												</div>
											</div>
											<div className="text-center mt-4 text-sm text-gray-500">
												Click card to flip
											</div>
										</button>
									</motion.li>
								)}
							</AnimatePresence>
						</ul>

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
