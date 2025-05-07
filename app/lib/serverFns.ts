import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getChapter } from "./shared/chapters";
import { getFlashcards } from "./shared/flashcards";
import { getLearningObjective } from "./shared/learningObjectives";
import {
	getAllTitles,
	getChaptersByTitle as getChaptersByTitleShared,
	getTitle,
} from "./shared/titles";
import { updateUserRole as updateUserRoleShared } from "./shared/users";

export const loadTitle = createServerFn({ method: "GET" })
	.validator((slug: string) => slug)
	.handler(async (ctx) => getTitle(ctx.data));

export const loadChapter = createServerFn({ method: "GET" })
	.validator(z.object({ titleSlug: z.string(), chapterSlug: z.string() }))
	.handler(async (ctx) => getChapter(ctx.data.titleSlug, ctx.data.chapterSlug));

export const loadLO = createServerFn({ method: "GET" })
	.validator((data: { loId: number }) => data.loId)
	.handler(async ({ data: loId }) => getLearningObjective(loId));

export const loadFlashcards = createServerFn({ method: "GET" })
	.validator((data: unknown) => z.object({ answerId: z.number() }).parse(data))
	.handler(async ({ data: { answerId } }) => getFlashcards(answerId));

export const updateUserRole = createServerFn({ method: "POST" })
	.validator(
		z.object({ userId: z.string(), role: z.enum(["student", "admin"]) }),
	)
	.handler(async ({ data: { userId, role } }) =>
		updateUserRoleShared(userId, role),
	);

export const getTitles = createServerFn({ method: "GET" }).handler(async () =>
	getAllTitles(),
);

export const getChaptersByTitle = createServerFn({ method: "GET" })
	.validator((titleId: number) => titleId)
	.handler(async (ctx) => getChaptersByTitleShared(ctx.data));
