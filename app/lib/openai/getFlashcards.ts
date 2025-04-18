import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { getAnswer } from "../db/answer";
import { getDBFlashcards, updateDBFlashcards } from "../db/flashcards";
import { getSession } from "../utils";
import { callOpenAI } from "./common";

export default async function getFlashcards(answerId: number) {
	const session = await getSession(getCookie("aitSession"));
	if (!session) throw new Error("Cannot get answer feedback: No session found");

	const answer = await getAnswer(answerId);
	if (!answer) {
		console.error("cannot get flashcards: No title found");
		return { answer: null, flashcards: [] };
	}
	const dbFlashcards = await getDBFlashcards(answerId);
	if (dbFlashcards.length > 0) return { answer, flashcards: dbFlashcards };

	const content = [
		`You're teaching chapter ${answer.chapterNum} of ${answer.titleName} by ${answer.author}.\n`,
		`Your student is trying to learn the learning objective "${answer.loName}"`,
		`which is defined as "${answer.loDescription}".\n`,
		`They were asked the question "${answer.questionText}"\n`,
		`They answered "${answer.answerText}"\n`,
		"To improve their knowledge, they want to look at some flashcards.\n",
		"Please create some flashcards that will help them improve their understanding of the learning objective.",
		"The student can only read markdown-formatted text.",
	].join(" ");
	const responseType = z.object({
		flashcards: z.array(
			z.object({
				front: z.string(),
				back: z.string(),
			}),
		),
	});
	const parsed = await callOpenAI(content, responseType, {
		userId: session.userId,
		queryKey: ["getFlashcards", answerId],
	});
	await updateDBFlashcards(answerId, parsed.flashcards);
	return { answer, flashcards: parsed.flashcards };
}
