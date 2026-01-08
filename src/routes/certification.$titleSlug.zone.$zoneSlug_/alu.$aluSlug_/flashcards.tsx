import * as Popover from "@radix-ui/react-popover";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { marked } from "marked";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import Layout from "../../../components/Layout";
import { useTRPC } from "../../../trpc/react";

export const Route = createFileRoute(
	"/certification/$titleSlug/zone/$zoneSlug_/alu/$aluSlug_/flashcards",
)({
	component: RouteComponent,
	loader: async ({
		context: { queryClient, session, trpc },
		params: { titleSlug, zoneSlug, aluSlug },
	}) => {
		if (!session) throw redirect({ href: "/login" });
		await queryClient.ensureQueryData(
			trpc.alu.getFlashcards.queryOptions({ titleSlug, zoneSlug, aluSlug }),
		);
		return { session };
	},
});

function RouteComponent() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const navigate = useNavigate();
	const { titleSlug, zoneSlug, aluSlug } = Route.useParams();

	const flashcardsQuery = useQuery(
		trpc.alu.getFlashcards.queryOptions({ titleSlug, zoneSlug, aluSlug }),
	);

	const generateMutation = useMutation(
		trpc.alu.generateFlashcards.mutationOptions({
			onSuccess: () => {
				// Invalidate to refresh state
				queryClient.invalidateQueries({
					queryKey: trpc.alu.getFlashcards.queryKey({
						titleSlug,
						zoneSlug,
						aluSlug,
					}),
				});
			},
		}),
	);

	const [currentCardIndex, setCurrentCardIndex] = useState(0);
	const [isFlipped, setIsFlipped] = useState(false);

	const data = flashcardsQuery.data;
	const flashcards = data?.flashcards || [];
	const totalCards = flashcards.length;
	const isComplete = data?.isComplete ?? false;
	const isGenerating = data?.isGenerating ?? false;

	// Auto-trigger generation if complete, no flashcards, and not already generating
	useEffect(() => {
		if (
			isComplete &&
			flashcards.length === 0 &&
			!isGenerating &&
			!generateMutation.isPending
		) {
			generateMutation.mutate({ titleSlug, zoneSlug, aluSlug });
		}
	}, [
		isComplete,
		flashcards.length,
		isGenerating,
		generateMutation,
		titleSlug,
		zoneSlug,
		aluSlug,
	]);

	// Poll for flashcards while generating
	useEffect(() => {
		if (!isGenerating && !generateMutation.isPending) return;

		const interval = setInterval(() => {
			queryClient.invalidateQueries({
				queryKey: trpc.alu.getFlashcards.queryKey({
					titleSlug,
					zoneSlug,
					aluSlug,
				}),
			});
		}, 3000);

		return () => clearInterval(interval);
	}, [
		isGenerating,
		generateMutation.isPending,
		queryClient,
		trpc.alu.getFlashcards,
		titleSlug,
		zoneSlug,
		aluSlug,
	]);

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

	const handleBackToZone = () => {
		navigate({
			to: "/certification/$titleSlug/zone/$zoneSlug",
			params: { titleSlug, zoneSlug },
		});
	};

	// Show loading state
	if (flashcardsQuery.isLoading) {
		return (
			<Layout
				title="Flashcards"
				backTo={`/certification/${titleSlug}/zone/${zoneSlug}`}
			>
				<div className="flex items-center justify-center py-12">
					<div className="w-8 h-8 border-2 border-gray-300 border-t-gray-600 rounded-full animate-spin" />
				</div>
			</Layout>
		);
	}

	// ALU not complete
	if (!isComplete) {
		return (
			<Layout
				title="Flashcards"
				backTo={`/certification/${titleSlug}/zone/${zoneSlug}`}
			>
				<div className="max-w-md mx-auto mt-8 text-center">
					<div className="bg-amber-50 border border-amber-200 rounded-2xl p-6">
						<svg
							className="w-12 h-12 text-amber-500 mx-auto mb-4"
							fill="none"
							viewBox="0 0 24 24"
							stroke="currentColor"
						>
							<path
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeWidth={2}
								d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
							/>
						</svg>
						<h2 className="text-lg font-semibold text-amber-800 mb-2">
							Complete the ALU First
						</h2>
						<p className="text-amber-700 mb-6">
							You need to finish all questions in this learning unit before
							flashcards can be generated.
						</p>
						<button
							type="button"
							onClick={handleBackToZone}
							className="w-full py-3 bg-amber-500 text-white rounded-xl font-medium hover:bg-amber-600 transition-colors"
						>
							Back to Zone
						</button>
					</div>
				</div>
			</Layout>
		);
	}

	// Generating flashcards
	if (flashcards.length === 0 && (isGenerating || generateMutation.isPending)) {
		return (
			<Layout
				title={data?.alu.name}
				backTo={`/certification/${titleSlug}/zone/${zoneSlug}`}
			>
				<div className="max-w-md mx-auto mt-8 text-center">
					<div className="bg-sky-50 border border-sky-200 rounded-2xl p-6">
						<div className="w-12 h-12 border-3 border-sky-200 border-t-sky-500 rounded-full animate-spin mx-auto mb-4" />
						<h2 className="text-lg font-semibold text-sky-800 mb-2">
							Generating Your Flashcards
						</h2>
						<p className="text-sky-700 mb-6">
							We're creating personalized flashcards based on your answers. This
							usually takes about 30 seconds.
						</p>
						<button
							type="button"
							onClick={handleBackToZone}
							className="w-full py-3 bg-sky-500 text-white rounded-xl font-medium hover:bg-sky-600 transition-colors"
						>
							Back to Zone
						</button>
					</div>
				</div>
			</Layout>
		);
	}

	// No flashcards and not generating (shouldn't happen due to auto-trigger, but handle it)
	if (flashcards.length === 0) {
		return (
			<Layout
				title={data?.alu.name}
				backTo={`/certification/${titleSlug}/zone/${zoneSlug}`}
			>
				<div className="max-w-md mx-auto mt-8 text-center">
					<div className="bg-gray-50 border border-gray-200 rounded-2xl p-6">
						<svg
							className="w-12 h-12 text-gray-400 mx-auto mb-4"
							fill="none"
							viewBox="0 0 24 24"
							stroke="currentColor"
						>
							<path
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeWidth={2}
								d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
							/>
						</svg>
						<h2 className="text-lg font-semibold text-gray-800 mb-2">
							No Flashcards Yet
						</h2>
						<p className="text-gray-600 mb-6">
							Generate personalized flashcards based on your performance in this
							learning unit.
						</p>
						<button
							type="button"
							onClick={() =>
								generateMutation.mutate({ titleSlug, zoneSlug, aluSlug })
							}
							disabled={generateMutation.isPending}
							className="w-full py-3 bg-sky-dark text-white rounded-xl font-medium hover:bg-sky-dark/90 transition-colors disabled:opacity-50"
						>
							{generateMutation.isPending
								? "Starting..."
								: "Generate Flashcards"}
						</button>
						<button
							type="button"
							onClick={handleBackToZone}
							className="w-full mt-3 py-3 bg-gray-100 text-gray-700 rounded-xl font-medium hover:bg-gray-200 transition-colors"
						>
							Back to Zone
						</button>
					</div>
				</div>
			</Layout>
		);
	}

	// Show flashcards
	return (
		<Layout
			title={data?.alu.name}
			backTo={`/certification/${titleSlug}/zone/${zoneSlug}`}
		>
			<div className="h-full flex flex-col gap-4">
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
														flashcards[currentCardIndex]?.front ?? "",
													),
												}}
											/>
										</div>
										<div className="absolute w-full h-full backface-hidden rotate-y-180 rounded-4xl p-2.5 bg-golden-light shadow-md flex items-center justify-center text-center">
											<div
												className="text-lg"
												dangerouslySetInnerHTML={{
													__html: marked(
														flashcards[currentCardIndex]?.back ?? "",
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
							<div className="text-center mt-4 text-sm text-gray-500 sr-only">
								Click card to flip
							</div>
						</motion.div>
					)}
				</AnimatePresence>

				<div className="flex flex-col items-center gap-4 mb-8">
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
					<button
						type="button"
						onClick={handleBackToZone}
						className="px-6 py-2 bg-gray-100 text-gray-700 rounded-xl font-medium hover:bg-gray-200 transition-colors"
					>
						Back to Zone
					</button>
				</div>
			</div>
		</Layout>
	);
}
