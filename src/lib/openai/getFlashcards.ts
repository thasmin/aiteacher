import { notifyBugsnag } from "../../../postgres/utils";
import { getSession } from "../auth";
import db from "../db/db";
import { getDBFlashcards, updateDBFlashcards } from "../db/flashcards";
import { openai } from "./common";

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
	const flashcards = await getDBFlashcards(chapterId, userId || session.userId);
	return { chapter, flashcards };
}

export async function generateFlashcards(chapterId: number, userId?: string) {
	const chapter = await getChapterInfo(chapterId);
	if (!chapter) {
		notifyBugsnag("cannot generate flashcards: No chapter found");
		throw new Error("Cannot generate flashcards: No chapter found");
	}

	const result = await openai.chat.completions.create({
		model: "gpt-4o-mini",
		messages: [
			{
				role: "system",
				content: `You are creating educational flashcards for a chapter. You must respond with valid JSON in this exact format:
				{"flashcards": [{"front": "<question or term>", "back": "<answer or definition>"}]}
				
				Title: ${chapter.titleName}
				Chapter: ${chapter.name}
				
				Create 8-12 flashcards that help students review and memorize key concepts from this chapter. Each flashcard should have:
				- Front: A clear question, term, or concept
				- Back: A comprehensive answer, definition, or explanation
				
				Focus on the most important concepts that students need to remember.`,
			},
		],
		temperature: 0.7,
		response_format: { type: "json_object" },
	});

	const content = result.choices[0]?.message?.content;
	if (!content) {
		notifyBugsnag("generateFlashcards: No response from OpenAI");
		throw new Error("generateFlashcards: No response from OpenAI");
	}

	let parsed: LLMResponse;
	try {
		parsed = JSON.parse(content) as LLMResponse;
	} catch (error) {
		notifyBugsnag("generateFlashcards: Invalid JSON response", error);
		throw new Error("generateFlashcards: Invalid JSON response from OpenAI");
	}

	if (!parsed.flashcards) {
		notifyBugsnag("generateFlashcards: No flashcards in response");
		throw new Error("generateFlashcards: No flashcards in response");
	}

	await updateDBFlashcards(chapterId, parsed.flashcards, userId);
	return { chapter, flashcards: parsed.flashcards };
}
