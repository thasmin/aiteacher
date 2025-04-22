import { loadChapter, loadFlashcards, loadLO, loadTitle } from "./serverFns";

export const titleQueryOptions = (titleId?: number) => ({
	queryKey: ["title", titleId],
	queryFn: () => loadTitle({ data: titleId ?? -1 }),
	enabled: !!titleId,
});

export const chapterQueryOptions = (chapterId?: number) => ({
	queryKey: ["chapter", chapterId],
	queryFn: () => loadChapter({ data: chapterId ?? -1 }),
	enabled: !!chapterId,
});

export const loQueryOptions = (loId: number) => ({
	queryKey: ["lo", loId],
	queryFn: () => loadLO({ data: { loId } }),
});

export const flashcardsQueryOptions = (answerId: number) => ({
	queryKey: ["flashcards", answerId],
	queryFn: () => loadFlashcards({ data: { answerId } }),
});
