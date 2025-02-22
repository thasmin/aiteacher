import { loadFlashcards, loadLO, loadLOs, loadTitle } from "./serverFns";

export const titleQueryOptions = (chapterId: number) => ({
	queryKey: ["title", chapterId],
	queryFn: () => loadTitle({ data: chapterId }),
});

export const losQueryOptions = (chapterId: number) => ({
	queryKey: ["los", chapterId],
	queryFn: () => loadLOs({ data: { chapterId } }),
});

export const loQueryOptions = (loId: number) => ({
	queryKey: ["lo", loId],
	queryFn: () => loadLO({ data: { loId } }),
});

export const flashcardsQueryOptions = (answerId: number) => ({
	queryKey: ["flashcards", answerId],
	queryFn: () => loadFlashcards({ data: { answerId } }),
});
