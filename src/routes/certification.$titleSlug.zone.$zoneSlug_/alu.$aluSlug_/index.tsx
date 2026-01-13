import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	createFileRoute,
	Link,
	redirect,
	useNavigate,
} from "@tanstack/react-router";
import { useSubscription } from "@trpc/tanstack-react-query";
import clsx from "clsx";
import { marked } from "marked";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import * as z from "zod/v4";
import Layout from "../../../components/Layout";
import { useToast } from "../../../components/ToastContext";
import { useTRPC } from "../../../trpc/react";

export const Route = createFileRoute(
	"/certification/$titleSlug/zone/$zoneSlug_/alu/$aluSlug_/",
)({
	component: RouteComponent,
	params: z.object({
		titleSlug: z.string(),
		zoneSlug: z.string(),
		aluSlug: z.string(),
	}),
	loader: async ({
		context: { queryClient, trpc, session },
		params: { titleSlug, zoneSlug, aluSlug },
		location,
	}) => {
		if (!session)
			throw redirect({ to: "/login", search: { back: location.pathname } });

		await queryClient.ensureQueryData(
			trpc.alu.getQuiz.queryOptions({ titleSlug, zoneSlug, aluSlug }),
		);

		return { session };
	},
});

interface ConfidenceSelectorProps {
	value: number | null;
	onChange: (value: number) => void;
	disabled?: boolean;
}

function ConfidenceSelector({
	value,
	onChange,
	disabled,
}: ConfidenceSelectorProps) {
	const labels = ["Not sure", "Slightly", "Somewhat", "Fairly", "Very sure"];

	return (
		<div className="space-y-2" data-testid="confidence-selector">
			<p className="text-sm font-medium text-gray-700">
				How confident are you in your answer?
			</p>
			<div className="flex gap-2">
				{[1, 2, 3, 4, 5].map((level) => (
					<button
						key={level}
						type="button"
						disabled={disabled}
						onClick={() => onChange(level)}
						data-testid={`confidence-${level}`}
						className={clsx(
							"flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-all",
							value === level
								? "bg-sky-dark text-white"
								: "bg-gray-100 text-gray-600 hover:bg-gray-200",
							disabled && "opacity-50 cursor-not-allowed",
						)}
					>
						<div className="text-lg">{level}</div>
						<div className="text-xs opacity-80">{labels[level - 1]}</div>
					</button>
				))}
			</div>
		</div>
	);
}

interface QuestionCardProps {
	question: {
		id: number;
		num: number;
		text: string;
		options: unknown;
		hint: string | null;
		type: "alu" | "gap_recovery" | "spaced_repetition";
	};
	questionIndex: number;
	totalQuestions: number;
	selectedOption: number | null;
	confidence: number | null;
	isSubmitted: boolean;
	isCorrect: boolean | null;
	feedback: string | null;
	isLoadingFeedback: boolean;
	hintShown: boolean;
	onSelectOption: (option: number) => void;
	onSelectConfidence: (confidence: number) => void;
	onShowHint: () => void;
	onSubmit: () => void;
	isSubmitting: boolean;
}

function QuestionCard({
	question,
	questionIndex,
	totalQuestions,
	selectedOption,
	confidence,
	isSubmitted,
	isCorrect,
	feedback,
	isLoadingFeedback,
	hintShown,
	onSelectOption,
	onSelectConfidence,
	onShowHint,
	onSubmit,
	isSubmitting,
}: QuestionCardProps) {
	const options = question.options as string[];
	const typeLabel =
		question.type === "gap_recovery"
			? "Gap Recovery"
			: question.type === "spaced_repetition"
				? "Spaced Repetition"
				: null;

	return (
		<motion.div
			initial={{ opacity: 0, y: 20 }}
			animate={{ opacity: 1, y: 0 }}
			exit={{ opacity: 0, y: -20 }}
			className="bg-white rounded-2xl shadow-lg p-6"
		>
			<div className="flex items-center justify-between mb-4">
				<span className="text-sm text-gray-500">
					Question {questionIndex + 1} of {totalQuestions}
				</span>
				{typeLabel && (
					<span
						className={clsx(
							"text-xs px-2 py-1 rounded-full",
							question.type === "gap_recovery"
								? "bg-amber-100 text-amber-700"
								: "bg-purple-100 text-purple-700",
						)}
					>
						{typeLabel}
					</span>
				)}
			</div>

			<h3 className="text-lg font-medium mb-4">{question.text}</h3>

			<div className="space-y-3 mb-6" data-testid="question-options">
				{options.map((option, index) => (
					<button
						key={index}
						type="button"
						disabled={isSubmitted}
						onClick={() => onSelectOption(index)}
						data-testid={`question-option-${index}`}
						className={clsx(
							"w-full p-4 rounded-xl text-left transition-all border-2",
							selectedOption === index
								? isSubmitted
									? isCorrect
										? "border-green-500 bg-green-50"
										: "border-red-500 bg-red-50"
									: "border-sky-dark bg-sky-50"
								: "border-gray-200 hover:border-gray-300",
							isSubmitted && "cursor-default",
						)}
					>
						<div className="flex items-start gap-3">
							<span
								className={clsx(
									"w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium flex-shrink-0",
									selectedOption === index
										? isSubmitted
											? isCorrect
												? "bg-green-500 text-white"
												: "bg-red-500 text-white"
											: "bg-sky-dark text-white"
										: "bg-gray-100 text-gray-600",
								)}
							>
								{String.fromCharCode(65 + index)}
							</span>
							<span className="pt-1">{option}</span>
						</div>
					</button>
				))}
			</div>

			{/* Hint section - show before submission if hint is available */}
			{!isSubmitted && question.hint && (
				<div className="mb-4">
					{!hintShown ? (
						<button
							type="button"
							onClick={onShowHint}
							className="flex items-center gap-2 text-sm text-amber-600 hover:text-amber-700 transition-colors"
						>
							<svg
								className="w-4 h-4"
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
							>
								<path
									strokeLinecap="round"
									strokeLinejoin="round"
									strokeWidth={2}
									d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"
								/>
							</svg>
							Need a hint?
						</button>
					) : (
						<div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
							<div className="flex items-start gap-2">
								<svg
									className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5"
									fill="none"
									viewBox="0 0 24 24"
									stroke="currentColor"
								>
									<path
										strokeLinecap="round"
										strokeLinejoin="round"
										strokeWidth={2}
										d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"
									/>
								</svg>
								<div>
									<p className="text-sm font-medium text-amber-800">Hint</p>
									<p className="text-sm text-amber-700 mt-1">{question.hint}</p>
								</div>
							</div>
						</div>
					)}
				</div>
			)}

			{!isSubmitted && selectedOption !== null && (
				<div className="space-y-4">
					<ConfidenceSelector
						value={confidence}
						onChange={onSelectConfidence}
						disabled={isSubmitting}
					/>

					<button
						type="button"
						disabled={confidence === null || isSubmitting}
						onClick={onSubmit}
						data-testid="submit-answer-button"
						className={clsx(
							"w-full py-3 rounded-xl font-medium transition-all",
							confidence !== null
								? "bg-sky-dark text-white hover:bg-sky-dark/90"
								: "bg-gray-200 text-gray-500 cursor-not-allowed",
						)}
					>
						{isSubmitting ? "Submitting..." : "Submit Answer"}
					</button>
				</div>
			)}

			{isSubmitted && (
				<div
					data-testid="answer-result"
					className={clsx(
						"p-4 rounded-xl",
						isCorrect ? "bg-green-50" : "bg-red-50",
					)}
				>
					<p
						data-testid={isCorrect ? "result-correct" : "result-incorrect"}
						className={clsx(
							"font-medium",
							isCorrect ? "text-green-700" : "text-red-700",
						)}
					>
						{isCorrect ? "Correct!" : "Incorrect"}
					</p>
					{isLoadingFeedback && (
						<div
							className="flex items-center gap-2 mt-2"
							data-testid="feedback-loading"
						>
							<div className="w-4 h-4 border-2 border-gray-300 border-t-gray-600 rounded-full animate-spin" />
							<span className="text-sm text-gray-500">
								Generating feedback...
							</span>
						</div>
					)}
					{feedback && (
						<p
							className="text-sm text-gray-600 mt-2"
							data-testid="feedback-text"
						>
							{feedback}
						</p>
					)}
				</div>
			)}
		</motion.div>
	);
}

function getKGSLabel(score: number): { label: string; color: string } {
	if (score < 0.3) return { label: "Mastered", color: "text-green-600" };
	if (score < 0.5) return { label: "Good", color: "text-sky-600" };
	if (score < 0.7) return { label: "Needs Work", color: "text-amber-600" };
	return { label: "Knowledge Gap", color: "text-red-600" };
}

function getKGSBarColor(score: number): string {
	if (score < 0.3) return "bg-green-500";
	if (score < 0.5) return "bg-sky-500";
	if (score < 0.7) return "bg-amber-500";
	return "bg-red-500";
}

// KGS History Modal Component
interface KGSHistoryModalProps {
	loId: number;
	loName: string;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

function KGSHistoryModal({
	loId,
	loName,
	open,
	onOpenChange,
}: KGSHistoryModalProps) {
	const trpc = useTRPC();
	const { data, isLoading } = useQuery({
		...trpc.alu.getKGSHistory.queryOptions({ loId }),
		enabled: open,
	});

	return (
		<Dialog.Root open={open} onOpenChange={onOpenChange}>
			<Dialog.Portal>
				<Dialog.Overlay className="fixed inset-0 bg-black/50 backdrop-blur-sm" />
				<Dialog.Content className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-white rounded-2xl shadow-xl max-w-2xl w-[90vw] max-h-[85vh] overflow-hidden">
					<div className="p-6 border-b border-gray-100">
						<Dialog.Title className="text-lg font-semibold">
							Mastery Score History
						</Dialog.Title>
						<Dialog.Description className="text-sm text-gray-500 mt-1">
							{loName}
						</Dialog.Description>
						<Dialog.Close className="absolute top-4 right-4 p-2 hover:bg-gray-100 rounded-lg transition-colors">
							<svg
								className="w-5 h-5 text-gray-500"
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
							>
								<path
									strokeLinecap="round"
									strokeLinejoin="round"
									strokeWidth={2}
									d="M6 18L18 6M6 6l12 12"
								/>
							</svg>
						</Dialog.Close>
					</div>

					<div className="p-6 overflow-y-auto max-h-[60vh]">
						{isLoading ? (
							<div className="flex items-center justify-center py-8">
								<div className="w-8 h-8 border-2 border-gray-300 border-t-gray-600 rounded-full animate-spin" />
							</div>
						) : data?.currentScore ? (
							<div className="space-y-6">
								{/* Current Score Summary */}
								<div className="bg-gray-50 rounded-xl p-4">
									<div className="flex items-center justify-between mb-2">
										<span className="text-sm text-gray-600">
											Current Mastery
										</span>
										<span
											className={clsx(
												"font-semibold",
												getKGSLabel(data.currentScore.score).color,
											)}
										>
											{Math.round((1 - data.currentScore.score) * 100)}%
										</span>
									</div>
									<div className="h-3 bg-gray-200 rounded-full overflow-hidden">
										<div
											className={clsx(
												"h-full transition-all",
												getKGSBarColor(data.currentScore.score),
											)}
											style={{
												width: `${Math.round((1 - data.currentScore.score) * 100)}%`,
											}}
										/>
									</div>
									<div className="flex justify-between mt-2 text-xs text-gray-500">
										<span>
											{data.currentScore.answerCount} answers recorded
										</span>
										<span
											className={getKGSLabel(data.currentScore.score).color}
										>
											{getKGSLabel(data.currentScore.score).label}
										</span>
									</div>
								</div>

								{/* How it works explanation */}
								<div className="bg-sky-50 rounded-xl p-4 text-sm">
									<h4 className="font-medium text-sky-800 mb-2">
										How your score is calculated
									</h4>
									<ul className="text-sky-700 space-y-1 text-xs">
										<li>
											• <strong>Correct + High confidence</strong> = Best score
											(true recall)
										</li>
										<li>
											• <strong>Correct + Low confidence</strong> = Good, but
											may be lucky guess
										</li>
										<li>
											• <strong>Incorrect + High confidence</strong> = Needs
											most work (misconception)
										</li>
										<li>
											• Each question contributes based on how much it tests
											this objective
										</li>
										<li>• Recent answers have more weight than older ones</li>
									</ul>
								</div>

								{/* History Timeline */}
								{data.history.length > 0 ? (
									<div>
										<h4 className="font-medium mb-3">Answer History</h4>
										<div className="space-y-3">
											{data.history.map((entry) => (
												<div
													key={entry.id}
													className={clsx(
														"p-3 rounded-lg border-l-4",
														entry.isCorrect
															? "bg-green-50 border-green-500"
															: "bg-red-50 border-red-500",
													)}
												>
													<div className="flex items-start justify-between gap-2">
														<p className="text-sm font-medium line-clamp-2">
															{entry.questionText}
														</p>
														<span
															className={clsx(
																"text-xs px-2 py-1 rounded-full flex-shrink-0",
																entry.isCorrect
																	? "bg-green-100 text-green-700"
																	: "bg-red-100 text-red-700",
															)}
														>
															{entry.isCorrect ? "Correct" : "Incorrect"}
														</span>
													</div>
													<div className="mt-2 grid grid-cols-2 md:grid-cols-4 gap-2 text-xs text-gray-600">
														<div>
															<span className="text-gray-400">Confidence:</span>{" "}
															{entry.confidence}/5
														</div>
														<div>
															<span className="text-gray-400">Weight:</span>{" "}
															{Math.round(entry.questionWeight * 100)}%
														</div>
														<div>
															<span className="text-gray-400">Before:</span>{" "}
															{entry.previousKGS !== null
																? `${Math.round((1 - entry.previousKGS) * 100)}%`
																: "N/A"}
														</div>
														<div>
															<span className="text-gray-400">After:</span>{" "}
															{Math.round((1 - entry.newKGS) * 100)}%
														</div>
													</div>
												</div>
											))}
										</div>
									</div>
								) : (
									<p className="text-gray-500 text-center py-4">
										No answer history yet
									</p>
								)}
							</div>
						) : (
							<p className="text-gray-500 text-center py-8">
								No score recorded for this learning objective yet
							</p>
						)}
					</div>
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	);
}

interface AluCompletionViewProps {
	alu: { num: number; name: string; slug: string };
	zone: { name: string; slug: string };
	title: { name: string; slug: string };
	learningObjectives: Array<{
		id: number;
		num: number;
		name: string;
		description: string;
		kgs: { score: number; answerCount: number } | null;
	}>;
	answers: Map<
		number,
		{
			selectedOption: number | null;
			confidence: number | null;
			isSubmitted: boolean;
			isCorrect: boolean | null;
			feedback: string | null;
		}
	>;
	nextAlu: {
		type: "same-zone" | "next-zone" | "complete";
		zoneSlug?: string;
		zoneName?: string;
		aluSlug?: string;
		aluName?: string;
	} | null;
	onNavigateToZone: () => void;
	onNavigateToNextAlu: () => void;
}

function AluCompletionView({
	alu,
	zone,
	title,
	learningObjectives,
	answers,
	nextAlu,
	onNavigateToZone,
	onNavigateToNextAlu,
}: AluCompletionViewProps) {
	const [selectedLoForHistory, setSelectedLoForHistory] = useState<{
		id: number;
		name: string;
	} | null>(null);

	const totalAnswered = Array.from(answers.values()).filter(
		(a) => a.isSubmitted,
	).length;
	const correctCount = Array.from(answers.values()).filter(
		(a) => a.isCorrect,
	).length;
	const incorrectCount = totalAnswered - correctCount;

	return (
		<Layout
			title={`ALU ${alu.num}: ${alu.name} - Complete`}
			backTo={`/certification/${title.slug}/zone/${zone.slug}`}
		>
			<div className="max-w-3xl mx-auto">
				{/* Completion Header */}
				<motion.div
					initial={{ opacity: 0, scale: 0.95 }}
					animate={{ opacity: 1, scale: 1 }}
					className="bg-gradient-to-br from-green-50 to-emerald-50 rounded-2xl p-6 mb-6 border border-green-200 text-center"
					data-testid="alu-completion-header"
				>
					<div className="w-16 h-16 bg-green-500 rounded-full flex items-center justify-center mx-auto mb-4">
						<svg
							className="w-8 h-8 text-white"
							fill="none"
							viewBox="0 0 24 24"
							stroke="currentColor"
						>
							<path
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeWidth={2}
								d="M5 13l4 4L19 7"
							/>
						</svg>
					</div>
					<h1
						className="text-2xl font-bold text-green-800 mb-2"
						data-testid="alu-complete-title"
					>
						ALU Complete!
					</h1>
					<p className="text-green-600">
						{title.name} &gt; Zone {zone.name} &gt; ALU {alu.num}
					</p>
				</motion.div>

				{/* Summary Stats */}
				<div className="grid grid-cols-2 gap-4 mb-6">
					<div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
						<div className="text-3xl font-bold text-green-600">
							{correctCount}
						</div>
						<div className="text-sm text-gray-500">Correct</div>
					</div>
					<div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
						<div className="text-3xl font-bold text-red-600">
							{incorrectCount}
						</div>
						<div className="text-sm text-gray-500">Incorrect</div>
					</div>
				</div>

				{/* Learning Objectives with KGS */}
				<div className="bg-white rounded-2xl shadow-lg p-6 mb-6">
					<h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
						<svg
							className="w-5 h-5 text-sky-dark"
							fill="none"
							viewBox="0 0 24 24"
							stroke="currentColor"
						>
							<path
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeWidth={2}
								d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"
							/>
						</svg>
						Learning Objectives
					</h2>

					<div className="space-y-4">
						{learningObjectives.map((lo) => {
							const kgsInfo = lo.kgs
								? getKGSLabel(lo.kgs.score)
								: { label: "Not assessed", color: "text-gray-400" };
							const barColor = lo.kgs
								? getKGSBarColor(lo.kgs.score)
								: "bg-gray-200";
							// Invert for display: lower KGS = higher mastery
							const masteryPercent = lo.kgs
								? Math.round((1 - lo.kgs.score) * 100)
								: 0;

							return (
								<div key={lo.id} className="border-l-4 border-sky pl-4 py-2">
									<div className="flex items-start justify-between gap-4">
										<div className="flex-1">
											<h3 className="font-medium text-sm">{lo.name}</h3>
											<p className="text-xs text-gray-500 mt-1">
												{lo.description}
											</p>
										</div>
										<div className="text-right flex-shrink-0 flex items-start gap-2">
											<div>
												<div
													className={clsx("text-sm font-medium", kgsInfo.color)}
												>
													{kgsInfo.label}
												</div>
												{lo.kgs && (
													<div className="text-xs text-gray-400">
														{masteryPercent}% mastery
													</div>
												)}
											</div>
											{lo.kgs && (
												<button
													type="button"
													onClick={() =>
														setSelectedLoForHistory({
															id: lo.id,
															name: lo.name,
														})
													}
													className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors"
													title="View score history"
												>
													<svg
														className="w-4 h-4 text-gray-400 hover:text-gray-600"
														fill="none"
														viewBox="0 0 24 24"
														stroke="currentColor"
													>
														<path
															strokeLinecap="round"
															strokeLinejoin="round"
															strokeWidth={2}
															d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
														/>
													</svg>
												</button>
											)}
										</div>
									</div>
									{lo.kgs && (
										<div className="mt-2 h-2 bg-gray-100 rounded-full overflow-hidden">
											<div
												className={clsx("h-full transition-all", barColor)}
												style={{ width: `${masteryPercent}%` }}
											/>
										</div>
									)}
								</div>
							);
						})}
					</div>
				</div>

				{/* Navigation */}
				<div className="flex flex-col gap-3">
					<div className="flex gap-3">
						<button
							type="button"
							onClick={onNavigateToZone}
							className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-xl font-medium hover:bg-gray-200 transition-all"
						>
							Back to Zone
						</button>
						{nextAlu && nextAlu.type !== "complete" && (
							<button
								type="button"
								onClick={onNavigateToNextAlu}
								className="flex-1 py-3 bg-sky-dark text-white rounded-xl font-medium hover:bg-sky-dark/90 transition-all"
							>
								{nextAlu.type === "next-zone"
									? `Next Zone: ${nextAlu.zoneName}`
									: `Next: ${nextAlu.aluName}`}
							</button>
						)}
						{nextAlu?.type === "complete" && (
							<div className="flex-1 py-3 bg-green-100 text-green-700 rounded-xl font-medium text-center">
								All ALUs Complete!
							</div>
						)}
					</div>
					<Link
						to="/certification/$titleSlug/zone/$zoneSlug/alu/$aluSlug/flashcards"
						params={{
							titleSlug: title.slug,
							zoneSlug: zone.slug,
							aluSlug: alu.slug,
						}}
						className="w-full py-3 bg-amber-100 text-amber-700 rounded-xl font-medium hover:bg-amber-200 transition-all text-center flex items-center justify-center gap-2"
					>
						<svg
							className="w-5 h-5"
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
						View Flashcards
					</Link>
				</div>
			</div>

			{/* KGS History Modal */}
			{selectedLoForHistory && (
				<KGSHistoryModal
					loId={selectedLoForHistory.id}
					loName={selectedLoForHistory.name}
					open={selectedLoForHistory !== null}
					onOpenChange={(open) => {
						if (!open) setSelectedLoForHistory(null);
					}}
				/>
			)}
		</Layout>
	);
}

function RouteComponent() {
	const { titleSlug, zoneSlug, aluSlug } = Route.useParams();
	const navigate = useNavigate();
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const toast = useToast();

	const { data } = useQuery(
		trpc.alu.getQuiz.queryOptions({ titleSlug, zoneSlug, aluSlug }),
	);

	// Get next ALU info for navigation after completion
	const { data: nextAluData } = useQuery({
		...trpc.alu.nextAlu.queryOptions({
			titleSlug,
			zoneSlug,
			currentAluSlug: aluSlug,
		}),
		enabled: !!data?.session.isComplete,
	});

	const [showLesson, setShowLesson] = useState(false);
	const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
	const [answers, setAnswers] = useState<
		Map<
			number,
			{
				selectedOption: number | null;
				confidence: number | null;
				isSubmitted: boolean;
				isCorrect: boolean | null;
				feedback: string | null;
				hintShown: boolean;
			}
		>
	>(new Map());
	const [hasInitializedAnswers, setHasInitializedAnswers] = useState(false);

	// Initialize answers from existing answers when data loads
	useEffect(() => {
		if (!data || hasInitializedAnswers) return;

		const existingAnswersMap = new Map<
			number,
			{
				selectedOption: number | null;
				confidence: number | null;
				isSubmitted: boolean;
				isCorrect: boolean | null;
				feedback: string | null;
				hintShown: boolean;
			}
		>();

		for (const answer of data.existingAnswers) {
			existingAnswersMap.set(answer.questionId, {
				selectedOption: answer.selectedOption,
				confidence: answer.confidence,
				isSubmitted: true,
				isCorrect: answer.isCorrect,
				feedback: answer.feedback,
				hintShown: answer.hintUsed,
			});
		}

		if (existingAnswersMap.size > 0) {
			setAnswers(existingAnswersMap);

			// Find the first unanswered question
			const allQuestions = [
				...data.questions.alu,
				...data.questions.gapRecovery,
				...data.questions.spacedRepetition,
			];
			const firstUnansweredIndex = allQuestions.findIndex(
				(q) => !existingAnswersMap.has(q.id),
			);

			if (firstUnansweredIndex >= 0) {
				setCurrentQuestionIndex(firstUnansweredIndex);
			} else if (allQuestions.length > 0) {
				// All answered - go to last question
				setCurrentQuestionIndex(allQuestions.length - 1);
			}
		}

		setHasInitializedAnswers(true);
	}, [data, hasInitializedAnswers]);

	// Subscribe to feedback updates for real-time streaming
	useSubscription({
		...trpc.alu.feedbackSubscription.subscriptionOptions(
			{ sessionId: data?.session.id ?? -1 },
			{
				onData: (feedbackData) => {
					if (!feedbackData) return;
					setAnswers((prev) => {
						const newAnswers = new Map(prev);
						const current = newAnswers.get(feedbackData.questionId);
						if (current && feedbackData.feedback) {
							newAnswers.set(feedbackData.questionId, {
								...current,
								feedback: feedbackData.feedback,
							});
						}
						return newAnswers;
					});
				},
			},
		),
		enabled: !!data?.session.id,
	});

	// Ref to track when scenario bottom is visible
	const scenarioEndRef = useRef<HTMLDivElement>(null);
	const hasMarkedViewedRef = useRef(false);

	const markLessonViewedMutation = useMutation(
		trpc.alu.markLessonViewed.mutationOptions(),
	);

	// Mark lesson as viewed when the bottom of the scenario scrolls into view
	useEffect(() => {
		const sessionId = data?.session.id;
		const alreadyViewed = data?.session.lessonViewed;

		// Skip if already viewed or no session
		if (!sessionId || alreadyViewed || hasMarkedViewedRef.current) return;

		const observer = new IntersectionObserver(
			(entries) => {
				const entry = entries[0];
				if (entry?.isIntersecting && !hasMarkedViewedRef.current) {
					hasMarkedViewedRef.current = true;
					markLessonViewedMutation.mutate({ sessionId });
				}
			},
			{ threshold: 1.0 }, // Fully visible
		);

		const el = scenarioEndRef.current;
		if (el) {
			observer.observe(el);
		}

		return () => {
			if (el) observer.unobserve(el);
		};
	}, [data?.session.id, data?.session.lessonViewed, markLessonViewedMutation]);

	const submitAnswerMutation = useMutation(
		trpc.alu.submitAnswer.mutationOptions({
			onSuccess: (result, variables) => {
				setAnswers((prev) => {
					const newAnswers = new Map(prev);
					const current = newAnswers.get(variables.questionId);
					if (current) {
						newAnswers.set(variables.questionId, {
							...current,
							isSubmitted: true,
							isCorrect: result.isCorrect,
						});
					}
					return newAnswers;
				});
				// Feedback will be streamed via the subscription
			},
			onError: (error) => {
				console.error("Failed to submit answer:", error);
				toast.show(`Failed to submit answer: ${error.message}`, {
					type: "error",
				});
			},
		}),
	);

	const completeSessionMutation = useMutation(
		trpc.alu.completeSession.mutationOptions({
			onSuccess: () => {
				// Invalidate queries to refresh data and show completion view
				queryClient.invalidateQueries({
					queryKey: trpc.alu.getQuiz.queryKey({ titleSlug, zoneSlug, aluSlug }),
				});
				queryClient.invalidateQueries({
					queryKey: trpc.zones.detail.queryKey({ titleSlug, zoneSlug }),
				});
				toast.show("ALU completed!", { type: "success" });
				// Stay on page - completion view will be shown automatically
			},
		}),
	);

	const handleShowLesson = useCallback(() => {
		setShowLesson((prev) => !prev);
	}, []);

	const handleSelectOption = useCallback(
		(questionId: number, option: number) => {
			setAnswers((prev) => {
				const newAnswers = new Map(prev);
				const current = newAnswers.get(questionId) || {
					selectedOption: null,
					confidence: null,
					isSubmitted: false,
					isCorrect: null,
					feedback: null,
					hintShown: false,
				};
				newAnswers.set(questionId, { ...current, selectedOption: option });
				return newAnswers;
			});
		},
		[],
	);

	const handleSelectConfidence = useCallback(
		(questionId: number, confidence: number) => {
			setAnswers((prev) => {
				const newAnswers = new Map(prev);
				const current = newAnswers.get(questionId) || {
					selectedOption: null,
					confidence: null,
					isSubmitted: false,
					isCorrect: null,
					feedback: null,
					hintShown: false,
				};
				newAnswers.set(questionId, { ...current, confidence });
				return newAnswers;
			});
		},
		[],
	);

	const handleShowHint = useCallback((questionId: number) => {
		setAnswers((prev) => {
			const newAnswers = new Map(prev);
			const current = newAnswers.get(questionId) || {
				selectedOption: null,
				confidence: null,
				isSubmitted: false,
				isCorrect: null,
				feedback: null,
				hintShown: false,
			};
			newAnswers.set(questionId, { ...current, hintShown: true });
			return newAnswers;
		});
	}, []);

	const handleSubmitAnswer = useCallback(
		(questionId: number) => {
			if (!data?.session.id) return;

			const answer = answers.get(questionId);
			if (
				answer?.selectedOption === null ||
				answer?.selectedOption === undefined
			)
				return;
			if (answer?.confidence === null) return;

			submitAnswerMutation.mutate({
				sessionId: data.session.id,
				questionId,
				selectedOption: answer.selectedOption,
				confidence: answer.confidence,
				hintUsed: answer.hintShown ?? false,
			});
		},
		[data?.session.id, answers, submitAnswerMutation],
	);

	const handlePreviousQuestion = useCallback(() => {
		if (currentQuestionIndex > 0) {
			setCurrentQuestionIndex((prev) => prev - 1);
		}
	}, [currentQuestionIndex]);

	const handleNextQuestion = useCallback(() => {
		if (!data) return;

		const allQuestions = [
			...data.questions.alu,
			...data.questions.gapRecovery,
			...data.questions.spacedRepetition,
		];

		if (currentQuestionIndex < allQuestions.length - 1) {
			setCurrentQuestionIndex((prev) => prev + 1);
		} else {
			// All questions answered, complete the session
			if (data.session.id) {
				completeSessionMutation.mutate({ sessionId: data.session.id });
			}
		}
	}, [data, currentQuestionIndex, completeSessionMutation]);

	if (!data) return null;

	const { alu, zone, title, session, learningObjectives, questions } = data;

	const allQuestions = [
		...questions.alu,
		...questions.gapRecovery,
		...questions.spacedRepetition,
	];

	const currentQuestion = allQuestions[currentQuestionIndex];
	const currentAnswer = currentQuestion
		? answers.get(currentQuestion.id)
		: null;

	// Show completion view when session is complete
	if (session.isComplete) {
		return (
			<AluCompletionView
				alu={{ ...alu, slug: aluSlug }}
				zone={zone}
				title={title}
				learningObjectives={learningObjectives}
				answers={answers}
				nextAlu={nextAluData ?? null}
				onNavigateToZone={() =>
					navigate({
						to: "/certification/$titleSlug/zone/$zoneSlug",
						params: { titleSlug, zoneSlug },
					})
				}
				onNavigateToNextAlu={() => {
					if (nextAluData && nextAluData.type !== "complete") {
						navigate({
							to: "/certification/$titleSlug/zone/$zoneSlug/alu/$aluSlug",
							params: {
								titleSlug,
								zoneSlug: nextAluData.zoneSlug ?? zoneSlug,
								aluSlug: nextAluData.aluSlug ?? "",
							},
						});
					}
				}}
			/>
		);
	}

	return (
		<Layout
			title={`ALU ${alu.num}: ${alu.name}`}
			backTo={`/certification/${titleSlug}/zone/${zoneSlug}`}
		>
			<div className="max-w-3xl mx-auto">
				{/* Header */}
				<div className="mb-6">
					<p className="text-sm text-gray-500">
						{title.name} &gt; Zone {zone.name}
					</p>
					<h1 className="text-xl font-bold">
						ALU {alu.num}: {alu.name}
					</h1>
				</div>

				{/* Scenario Section */}
				<div className="bg-gradient-to-br from-sky-50 to-white rounded-2xl p-6 mb-6 border border-sky/20">
					<h2 className="font-semibold mb-3 flex items-center gap-2">
						<svg
							className="w-5 h-5 text-sky-dark"
							fill="none"
							viewBox="0 0 24 24"
							stroke="currentColor"
						>
							<path
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeWidth={2}
								d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
							/>
						</svg>
						Scenario
					</h2>
					<div
						className="prose prose-sm max-w-none"
						dangerouslySetInnerHTML={{
							__html: marked.parse(alu.scenario ?? ""),
						}}
					/>
					{/* Invisible marker to detect when scenario bottom is visible */}
					<div ref={scenarioEndRef} className="h-1" />
				</div>

				{/* Learning Objectives */}
				{learningObjectives.length > 0 && (
					<div className="mb-6">
						<button
							type="button"
							onClick={handleShowLesson}
							className={clsx(
								"w-full p-4 rounded-xl border-2 transition-all text-left",
								showLesson || session.lessonViewed
									? "border-sky bg-sky-50"
									: "border-gray-200 hover:border-sky hover:bg-sky-50/50",
							)}
						>
							<div className="flex items-center justify-between">
								<div>
									<h3 className="font-medium">Learning Objectives</h3>
									<p className="text-sm text-gray-500">
										{showLesson
											? "Click to collapse"
											: "Click to expand learning objectives"}
									</p>
								</div>
								<svg
									className={clsx(
										"w-5 h-5 transition-transform",
										showLesson && "rotate-180",
									)}
									fill="none"
									viewBox="0 0 24 24"
									stroke="currentColor"
								>
									<path
										strokeLinecap="round"
										strokeLinejoin="round"
										strokeWidth={2}
										d="M19 9l-7 7-7-7"
									/>
								</svg>
							</div>
						</button>

						<AnimatePresence>
							{showLesson && (
								<motion.div
									initial={{ height: 0, opacity: 0 }}
									animate={{ height: "auto", opacity: 1 }}
									exit={{ height: 0, opacity: 0 }}
									className="overflow-hidden"
								>
									<ul className="mt-4 space-y-3 pl-4">
										{learningObjectives.map((lo) => (
											<li
												key={lo.id}
												className="border-l-2 border-sky pl-4 py-2"
											>
												<h4 className="font-medium text-sm">{lo.name}</h4>
												<p className="text-sm text-gray-600">
													{lo.description}
												</p>
											</li>
										))}
									</ul>
								</motion.div>
							)}
						</AnimatePresence>
					</div>
				)}

				{/* Progress Bar */}
				<div className="mb-6">
					<div className="flex items-center justify-between text-sm text-gray-500 mb-2">
						<span>Progress</span>
						<span>
							{answers.size} / {allQuestions.length} answered
						</span>
					</div>
					<div className="h-2 bg-gray-200 rounded-full overflow-hidden">
						<div
							className="h-full bg-sky-dark transition-all duration-300"
							style={{
								width: `${(Array.from(answers.values()).filter((a) => a.isSubmitted).length / allQuestions.length) * 100}%`,
							}}
						/>
					</div>
				</div>

				{/* Question */}
				{currentQuestion && (
					<AnimatePresence mode="wait">
						<QuestionCard
							key={currentQuestion.id}
							question={currentQuestion}
							questionIndex={currentQuestionIndex}
							totalQuestions={allQuestions.length}
							selectedOption={currentAnswer?.selectedOption ?? null}
							confidence={currentAnswer?.confidence ?? null}
							isSubmitted={currentAnswer?.isSubmitted ?? false}
							isCorrect={currentAnswer?.isCorrect ?? null}
							feedback={currentAnswer?.feedback ?? null}
							isLoadingFeedback={
								(currentAnswer?.isSubmitted ?? false) &&
								currentAnswer?.isCorrect === false &&
								!currentAnswer?.feedback
							}
							hintShown={currentAnswer?.hintShown ?? false}
							onSelectOption={(option) =>
								handleSelectOption(currentQuestion.id, option)
							}
							onSelectConfidence={(confidence) =>
								handleSelectConfidence(currentQuestion.id, confidence)
							}
							onShowHint={() => handleShowHint(currentQuestion.id)}
							onSubmit={() => handleSubmitAnswer(currentQuestion.id)}
							isSubmitting={submitAnswerMutation.isPending}
						/>
					</AnimatePresence>
				)}

				{/* Navigation Buttons */}
				{(currentAnswer?.isSubmitted || currentQuestionIndex > 0) && (
					<motion.div
						initial={{ opacity: 0, y: 20 }}
						animate={{ opacity: 1, y: 0 }}
						className="mt-6 flex gap-3"
						data-testid="navigation-buttons"
					>
						{currentQuestionIndex > 0 && (
							<button
								type="button"
								onClick={handlePreviousQuestion}
								data-testid="previous-question-button"
								className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-xl font-medium hover:bg-gray-200 transition-all"
							>
								Previous
							</button>
						)}
						{currentAnswer?.isSubmitted && (
							<button
								type="button"
								onClick={handleNextQuestion}
								disabled={completeSessionMutation.isPending}
								data-testid={
									currentQuestionIndex < allQuestions.length - 1
										? "next-question-button"
										: "complete-alu-button"
								}
								className={clsx(
									"py-3 bg-sky-dark text-white rounded-xl font-medium hover:bg-sky-dark/90 transition-all",
									currentQuestionIndex > 0 ? "flex-1" : "w-full",
								)}
							>
								{currentQuestionIndex < allQuestions.length - 1
									? "Next Question"
									: completeSessionMutation.isPending
										? "Completing..."
										: "Complete ALU"}
							</button>
						)}
					</motion.div>
				)}
			</div>
		</Layout>
	);
}
