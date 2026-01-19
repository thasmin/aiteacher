import { useEffect, useState } from "react";
import type { StreamedAnswer } from "../trpc/los";

interface DoneEvent {
	type: "done";
}

interface FeedbackDataEvent {
	type: "feedback";
	answerId: number;
	questionId: number;
	isComplete: boolean;
	isCorrect: boolean | null;
	feedback: string | null;
	answerText: string;
}

type FeedbackEvent = DoneEvent | FeedbackDataEvent;

export function useFeedbackSSE(evalId: number | undefined) {
	const [answers, setAnswers] = useState<StreamedAnswer[]>([]);
	const [isComplete, setIsComplete] = useState(false);
	const [error, setError] = useState<Error | null>(null);

	useEffect(() => {
		if (!evalId || evalId < 0) return;

		const eventSource = new EventSource(`/api/sse/feedback/${evalId}`);

		eventSource.onmessage = (event) => {
			try {
				const data: FeedbackEvent = JSON.parse(event.data);

				if (data.type === "done") {
					setIsComplete(true);
					eventSource.close();
					return;
				}

				if (data.type === "feedback") {
					setAnswers((prev) => {
						const existing = prev.find((p) => p.questionId === data.questionId);
						const updated: StreamedAnswer = {
							id: data.answerId,
							questionId: data.questionId,
							isComplete: data.isComplete,
							isCorrect: data.isCorrect ?? undefined,
							feedback: data.feedback,
							answerText: data.answerText || existing?.answerText,
						};
						return [
							...prev.filter((p) => p.questionId !== data.questionId),
							updated,
						];
					});
				}
			} catch (e) {
				console.error("Failed to parse SSE event:", e);
			}
		};

		eventSource.onerror = (event) => {
			console.error("SSE error:", event);
			setError(new Error("Connection to feedback stream failed"));
			eventSource.close();
		};

		return () => {
			eventSource.close();
		};
	}, [evalId]);

	return { answers, isComplete, error };
}
