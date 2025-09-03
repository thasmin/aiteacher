import { notifyBugsnag } from "../../../postgres/utils";
import { getSession } from "../auth";
import db from "../db/db";
import { getDBFlashcards } from "../db/flashcards";

interface ChapterInfo {
	id: number;
	name: string;
	titleName: string;
}

async function getChapterInfo(chapterId: number): Promise<ChapterInfo | null> {
	const result = await db
		.selectFrom("chapters as c")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.select(["c.id", "c.name", "t.name as titleName"])
		.where("c.id", "=", chapterId)
		.executeTakeFirst();

	return result as ChapterInfo | null;
}

export async function getExistingFlashcards(
	chapterId: number,
	userId?: string,
) {
	const session = await getSession();
	if (!session) throw new Error("Cannot get flashcards: No session found");
	const chapter = await getChapterInfo(chapterId);
	if (!chapter) {
		notifyBugsnag("cannot get flashcards: No chapter found");
		return { chapter: null, flashcards: [] };
	}
	const flashcards = await getDBFlashcards(chapterId, userId || session.userId);
	return { chapter, flashcards };
}
