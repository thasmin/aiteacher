import { notifyBugsnag } from "../../../postgres/utils";
import { getSession } from "../auth";
import { getAnswer } from "../db/answer";
import { getDBFlashcards, updateDBFlashcards } from "../db/flashcards";
import { latitude } from "./common";

interface LLMResponse {
	flashcards: {
		front: string;
		back: string;
	}[];
}

export default async function getFlashcards(answerId: number) {
	const session = await getSession();
	if (!session) throw new Error("Cannot get answer feedback: No session found");

	const answer = await getAnswer(answerId);
	if (!answer) {
		notifyBugsnag("cannot get flashcards: No title found");
		return { answer: null, flashcards: [] };
	}
	const dbFlashcards = await getDBFlashcards(answerId);
	if (dbFlashcards.length > 0) return { answer, flashcards: dbFlashcards };

	// TODO: change flashcards so they are for a chapter
	const result = await latitude.prompts.run("get-flashcards", {
		parameters: {
			titleName: answer.titleName,
			chapterName: answer.chapterName,
		},
	});
	const parsed =
		result?.response.streamType === "object"
			? (result.response.object as LLMResponse)
			: null;
	if (!parsed) throw new Error("getFlashcards: No response from Latitude");
	await updateDBFlashcards(answerId, parsed.flashcards);
	return { answer, flashcards: parsed.flashcards };
}
