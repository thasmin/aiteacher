import {
	loadFlashcards,
	loadLO,
	loadLOQuestions,
	loadLOs,
	loadLesson,
	loadTitle,
} from "./serverFns";

export const titleQueryOptions = (chapterId?: number) => ({
	queryKey: ["title", chapterId],
	queryFn: () => loadTitle({ data: chapterId ?? -1 }),
	enabled: !!chapterId,
});

export const losQueryOptions = (chapterId?: number) => ({
	queryKey: ["los", chapterId],
	queryFn: () => loadLOs({ data: { chapterId: chapterId ?? -1 } }),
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

export const lessonQueryOptions = (answerId: number, step: number) => ({
	queryKey: ["lesson", answerId, step],
	queryFn: () => loadLesson({ data: { answerId, step } }),
});

export const loQuestionsQueryOptions = (loId: number) => ({
	queryKey: ["lo", loId, "questions"],
	queryFn: () => loadLOQuestions({ data: { loId } }),
});
