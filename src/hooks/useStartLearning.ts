import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useToast } from "../components/ToastContext";
import { authClient } from "../lib/authClient";
import { getErrorMessage } from "../lib/errors";

interface Chapter {
	slug: string;
	hasAccess: boolean;
}

interface UseStartLearningOptions {
	titleSlug: string;
	chapters: Chapter[] | undefined;
}

export function useStartLearning({
	titleSlug,
}: UseStartLearningOptions) {
	const navigate = useNavigate();
	const toast = useToast();
	const [email, setEmail] = useState("");
	const [isStarting, setIsStarting] = useState(false);

	const handleStartLearning = async () => {
		if (isStarting) return;

		if (!email.trim()) {
			toast.show("Please enter your email address", { type: "error" });
			return;
		}

		try {
			setIsStarting(true);

			await authClient.oneStepSignUp({ email });

			navigate({
				to: "/certification/$slug",
				params: {
					slug: titleSlug,
				},
			});
		} catch (error) {
			authClient.signOut();
			toast.show(getErrorMessage(error) ?? "Failed to start learning", {
				type: "error",
			});
			setIsStarting(false);
		}
	};

	return {
		email,
		setEmail,
		isStarting,
		handleStartLearning,
	};
}
