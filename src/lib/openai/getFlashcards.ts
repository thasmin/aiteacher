import { notifyBugsnag } from "../../../postgres/utils";
import { getSession } from "../auth";
import db from "../db/db";
import { getDBFlashcards, updateDBFlashcards } from "../db/flashcards";
import { latitude } from "./common";

interface LLMResponse {
	flashcards: {
		front: string;
		back: string;
	}[];
}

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
	const dbFlashcards = await getDBFlashcards(
		chapterId,
		userId || session.userId,
	);
	return { chapter, flashcards: dbFlashcards };
}

export async function generateFlashcards(chapterId: number, userId?: string) {
	const chapter = await getChapterInfo(chapterId);
	if (!chapter) throw new Error("Cannot generate flashcards: No chapter found");

	// Generate new flashcards for this chapter
	const result = await latitude.prompts.run("get-flashcards", {
		parameters: {
			titleName: chapter.titleName,
			chapterName: chapter.name,
		},
	});
	const parsed =
		result?.response.streamType === "object"
			? (result.response.object as LLMResponse)
			: null;
	if (!parsed) throw new Error("generateFlashcards: No response from Latitude");
	await updateDBFlashcards(chapterId, parsed.flashcards, userId);
	return { chapter, flashcards: parsed.flashcards };
}
