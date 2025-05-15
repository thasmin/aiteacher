import { loadChapter, loadFlashcards, loadLO, loadTitle } from "./serverFns";
import loadProgress from "./serverFns/getProgress";

export const titleQueryOptions = (slug: string) => ({
	queryKey: ["title", slug],
	queryFn: () => loadTitle({ data: slug }),
});

export const chapterQueryOptions = (
	titleSlug: string,
	chapterSlug: string,
) => ({
	queryKey: ["title", titleSlug, "chapter", chapterSlug],
	queryFn: () => loadChapter({ data: { titleSlug, chapterSlug } }),
});

export const loQueryOptions = (loId: number) => ({
	queryKey: ["lo", loId],
	queryFn: () => loadLO({ data: { loId } }),
});

export const flashcardsQueryOptions = (answerId: number) => ({
	queryKey: ["flashcards", answerId],
	queryFn: () => loadFlashcards({ data: { answerId } }),
});

export const progressQueryOptions = (slug: string) => ({
	queryKey: ["title", slug, "progress"],
	queryFn: () => loadProgress({ data: { slug } }),
});
