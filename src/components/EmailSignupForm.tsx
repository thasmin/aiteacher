import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTRPC } from "../trpc/react";

interface EmailSignupFormProps {
	className?: string;
	size?: "default" | "large" | "small";
	placeholder?: string;
	buttonText?: string;
	successMessage?: string;
	buttonColor?: "sky" | "emerald";
}

export default function EmailSignupForm({
	className = "",
	size = "default",
	placeholder = "Enter your email",
	buttonText = "Get Notified",
	successMessage = "Thanks! We'll notify you on launch day.",
	buttonColor = "sky",
}: EmailSignupFormProps) {
	const [email, setEmail] = useState("");
	const [isSubmitted, setIsSubmitted] = useState(false);
	const [error, setError] = useState("");

	const trpc = useTRPC();
	const signupMutation = useMutation(
		trpc.emailSignup.signup.mutationOptions({
			onSuccess: () => {
				setIsSubmitted(true);
				setError("");
			},
			onError: (error) => {
				setError(error.message);
			},
		}),
	);

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		setError("");
		signupMutation.mutate({ email });
	};

	if (isSubmitted) {
		return (
			<div className={`text-center ${className}`}>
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
					<span className="font-medium">{successMessage}</span>
				</div>
			</div>
		);
	}

	const sizeClasses = {
		small: "px-4 py-2 text-sm",
		default: "px-6 py-3 text-base",
		large: "px-8 py-4 text-lg",
	};

	const buttonColorClasses = {
		sky: "bg-gradient-to-r from-sky-600 to-sky-700 hover:from-sky-700 hover:to-sky-800 focus:border-sky-500",
		emerald:
			"bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 focus:border-emerald-500",
	};

	const inputFocusClasses = {
		sky: "focus:border-sky-500",
		emerald: "focus:border-emerald-500",
	};

	return (
		<div className={className}>
			<form
				onSubmit={handleSubmit}
				className="flex flex-col sm:flex-row gap-3 max-w-lg mx-auto"
			>
				<input
					type="email"
					value={email}
					onChange={(e) => setEmail(e.target.value)}
					placeholder={placeholder}
					required
					disabled={signupMutation.isPending}
					className={`flex-1 border-2 border-gray-300 rounded-full focus:outline-none text-center transition-colors bg-white disabled:opacity-50 ${sizeClasses[size]} ${inputFocusClasses[buttonColor]}`}
				/>
				<button
					type="submit"
					disabled={signupMutation.isPending}
					className={`text-white rounded-full font-bold transition-all duration-300 hover:scale-105 shadow-lg whitespace-nowrap disabled:opacity-50 disabled:hover:scale-100 ${sizeClasses[size]} ${buttonColorClasses[buttonColor]}`}
				>
					{signupMutation.isPending ? "Signing up..." : buttonText}
				</button>
			</form>
			{error && (
				<div className="mt-3 text-center">
					<div className="inline-flex items-center gap-2 px-4 py-2 bg-red-100 text-red-800 rounded-full text-sm">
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
		</div>
	);
}
