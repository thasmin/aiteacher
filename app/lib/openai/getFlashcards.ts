import { zodResponseFormat } from "openai/helpers/zod";
import { z } from "zod";
import openai from "./common";
import { getDBFlashcards, updateDBFlashcards } from "../db/flashcards";
import { getChapterContent, getSession } from "../utils";
import { getAnswer } from "../db/answer";
import { getCookie } from "vinxi/http";

const FlashcardResponse = z.object({
	flashcards: z.array(
		z.object({
			front: z.string(),
			back: z.string(),
		}),
	),
});

export default async function getFlashcards(answerId: number) {
	const answer = await getAnswer(answerId);
	if (!answer) {
		console.error("cannot get flashcards: No title found");
		return { answer: null, flashcards: [] };
	}
	const dbFlashcards = await getDBFlashcards(answerId);
	if (dbFlashcards.length > 0) return { answer, flashcards: dbFlashcards };

	const chapterContent = await getChapterContent({
		titleId: answer.titleId,
		num: answer.chapterNum,
	});
	const completion = await openai.chat.completions.create({
		model: "gpt-4o-mini",
		messages: [
			{
				role: "user",
				content: [
					`You're teaching chapter ${answer.chapterNum} of ${answer.titleName} by ${answer.author}.\n`,
					chapterContent
						? `The content of the chapter is:\n${chapterContent}\n`
						: "",
					`Your student is trying to learn the learning objective "${answer.loName}"`,
					`which is defined as "${answer.loDescription}".\n`,
					`They were asked the question "${answer.questionText}"\n`,
					`They answered "${answer.answerText}"\n`,
					"To improve their knowledge, they want to look at some flashcards.\n",
					"Please create some flashcards that will help them improve their understanding of the learning objective.",
					"The student can only read markdown-formatted text.",
				].join(" "),
			},
		],
		response_format: zodResponseFormat(FlashcardResponse, "event"),
	});
	const message = completion.choices[0].message;
	const parsed = FlashcardResponse.safeParse(
		JSON.parse(message.content ?? "[]"),
	);
	if (!parsed.success) {
		console.error(parsed.error);
		return { answer, flashcards: [] };
	}
	await updateDBFlashcards(answerId, parsed.data.flashcards);
	return { answer, flashcards: parsed.data.flashcards };
}
