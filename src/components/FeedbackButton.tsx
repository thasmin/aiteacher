import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { createContext, useContext, useState } from "react";
import { useTRPC } from "../trpc/react";

interface FeedbackContextType {
	openFeedback: () => void;
}

const FeedbackContext = createContext<FeedbackContextType | undefined>(
	undefined,
);

export function useFeedback() {
	const context = useContext(FeedbackContext);
	if (!context) {
		throw new Error("useFeedback must be used within FeedbackProvider");
	}
	return context;
}

interface FeedbackProviderProps {
	children: React.ReactNode;
	openFeedback: () => void;
}

export function FeedbackProvider({
	children,
	openFeedback,
}: FeedbackProviderProps) {
	return (
		<FeedbackContext.Provider value={{ openFeedback }}>
			{children}
		</FeedbackContext.Provider>
	);
}

interface FeedbackButtonProps {
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
}

export default function FeedbackButton({
	open: controlledOpen,
	onOpenChange: controlledOnOpenChange,
}: FeedbackButtonProps = {}) {
	const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
	const isControlled = controlledOpen !== undefined;
	const isOpen = isControlled ? controlledOpen : uncontrolledOpen;
	const setIsOpen =
		controlledOnOpenChange ?? ((open: boolean) => setUncontrolledOpen(open));
	const [message, setMessage] = useState("");
	const [isSubmitted, setIsSubmitted] = useState(false);
	const [error, setError] = useState("");

	const trpc = useTRPC();
	const sessionQuery = useQuery(trpc.session.getSession.queryOptions());
	const session = sessionQuery.data;
	const feedbackMutation = useMutation(
		trpc.feedback.sendFeedback.mutationOptions({
			onSuccess: () => {
				setIsSubmitted(true);
				setError("");
				setMessage("");
				// Auto-close after showing success message
				setTimeout(() => {
					setIsOpen(false);
					setIsSubmitted(false);
				}, 2000);
			},
			onError: (error) => {
				setError(error.message);
			},
		}),
	);

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		if (!message.trim()) return;
		setError("");
		feedbackMutation.mutate({ message: message.trim() });
	};

	const handleOpenChange = (open: boolean) => {
		setIsOpen(open);
		if (!open) {
			// Reset form when closing
			setMessage("");
			setError("");
			setIsSubmitted(false);
		}
	};

	return (
		<Dialog.Root open={isOpen} onOpenChange={handleOpenChange}>
			<Dialog.Trigger
				className={clsx(
					"fixed bottom-6 right-6 z-50 bg-white border-2 text-sky border-sky rounded-full p-4 shadow-lg transition-all duration-300 hover:scale-105 focus:outline-none focus:ring-4 focus:ring-sky/20",
					(!session || session.isAnonymous) && "hidden",
				)}
				title="Send Feedback"
			>
				<svg
					className="w-6 h-6"
					fill="none"
					stroke="currentColor"
					viewBox="0 0 24 24"
				>
					<path
						strokeLinecap="round"
						strokeLinejoin="round"
						strokeWidth={2}
						d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
					/>
				</svg>
			</Dialog.Trigger>

			<Dialog.Portal>
				<Dialog.Overlay className="fixed inset-0 bg-black/50 z-40" />
				<Dialog.Content className="fixed top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 bg-white rounded-3xl shadow-slight border border-[#EAEAEA] p-6 w-full max-w-md mx-4 z-50">
					<Dialog.Title className="text-xl font-semibold text-gray-900 mb-4 text-center">
						Send Feedback
					</Dialog.Title>

					{isSubmitted ? (
						<div className="text-center py-8">
							<div className="inline-flex items-center gap-2 px-6 py-3 bg-green-100 text-green-800 rounded-full">
								<svg
									className="w-5 h-5"
									fill="none"
									stroke="currentColor"
									viewBox="0 0 24 24"
								>
									<path
										strokeLinecap="round"
										strokeLinejoin="round"
										strokeWidth={2}
										d="M5 13l4 4L19 7"
									/>
								</svg>
								<span className="font-medium">Feedback sent! Thank you!</span>
							</div>
						</div>
					) : (
						<form onSubmit={handleSubmit}>
							<div className="mb-4">
								<textarea
									value={message}
									onChange={(e) => setMessage(e.target.value)}
									placeholder="Share your feedback, suggestions, or report any issues..."
									required
									disabled={feedbackMutation.isPending}
									rows={4}
									maxLength={1000}
									className="w-full p-3 border-2 border-gray-300 rounded-lg focus:border-sky focus:outline-none resize-none disabled:opacity-50 transition-colors"
								/>
								<div className="text-right text-sm text-gray-500 mt-1">
									{message.length}/1000
								</div>
							</div>

							{error && (
								<div className="mb-4">
									<div className="flex items-center gap-2 px-4 py-2 bg-red-100 text-red-800 rounded-lg text-sm">
										<svg
											className="w-4 h-4"
											fill="none"
											stroke="currentColor"
											viewBox="0 0 24 24"
										>
											<path
												strokeLinecap="round"
												strokeLinejoin="round"
												strokeWidth={2}
												d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
											/>
										</svg>
										<span>{error}</span>
									</div>
								</div>
							)}

							<div className="flex gap-3">
								<Dialog.Close asChild>
									<button
										type="button"
										className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors"
									>
										Cancel
									</button>
								</Dialog.Close>
								<button
									type="submit"
									disabled={feedbackMutation.isPending || !message.trim()}
									className="flex-1 px-4 py-2 bg-sky hover:bg-sky-dark text-white rounded-lg font-semibold transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
								>
									{feedbackMutation.isPending ? "Sending..." : "Send Feedback"}
								</button>
							</div>
						</form>
					)}
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
