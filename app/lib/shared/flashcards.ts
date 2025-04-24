import { json } from "@tanstack/react-start";
import { getSession } from "../auth";
import getFlashcardsFromOpenAI from "../openai/getFlashcards";

export async function getFlashcards(answerId: number) {
	const session = await getSession();
	if (!session) throw json({ error: "No session found" }, { status: 401 });
	return getFlashcardsFromOpenAI(answerId);
}
