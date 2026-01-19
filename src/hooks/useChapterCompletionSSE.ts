import { useEffect, useState } from "react";

interface ChapterCompletionEvent {
	type: "ready" | "processing";
	knowledgeGap?: string;
	isComplete?: boolean;
}

export function useChapterCompletionSSE(chapterId: number | undefined) {
	const [knowledgeGap, setKnowledgeGap] = useState("");
	const [isComplete, setIsComplete] = useState(true);
	const [error, setError] = useState<Error | null>(null);

	useEffect(() => {
		if (!chapterId || chapterId === 0) return;

		const eventSource = new EventSource(`/api/sse/chapter-review/${chapterId}`);

		eventSource.onmessage = (event) => {
			try {
				const data: ChapterCompletionEvent = JSON.parse(event.data);

				if (data.type === "processing") {
					setIsComplete(false);
					return;
				}

				if (data.type === "ready") {
					setKnowledgeGap(data.knowledgeGap ?? "");
					setIsComplete(data.isComplete ?? true);
					eventSource.close();
				}
			} catch (e) {
				console.error("Failed to parse SSE event:", e);
			}
		};

		eventSource.onerror = (event) => {
			console.error("SSE error:", event);
			setError(new Error("Connection to chapter completion stream failed"));
			eventSource.close();
		};

		return () => {
			eventSource.close();
		};
	}, [chapterId]);

	return { knowledgeGap, isComplete, error };
}
