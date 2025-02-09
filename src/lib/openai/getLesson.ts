export const prerender = false;

import { zodResponseFormat } from "openai/helpers/zod";
import { z } from "zod";
import openai from "./common";
import { getDBLesson, updateDBLesson } from "../db/lesson";
import { getChapterContent } from "../utils";

const LessonResponse = z.object({
	text: z.string(),
});

export default async function getLesson(answerId: number, step: number) {
	const data = getDBLesson(answerId, step);
	if (!data) {
		console.error("No answer found");
		return null;
	}
	const stepText = JSON.parse(data.nextSteps)[step];
	if (!stepText) {
		console.error("Step not found");
		return null;
	}
	if (data.lessonText && data.lessonText.length > 0)
		return {
			rowid: data.lessonId,
			text: data.lessonText,
		};

	const chapterContent = await getChapterContent({
		titleId: data.titleId,
		num: data.chapterNum,
	});
	const completion = await openai.chat.completions.create({
		model: "gpt-4o-mini",
		messages: [
			{
				role: "user",
				content: [
					`You're teaching chapter ${data.chapterNum} of ${data.titleName} by ${data.author}.\n`,
					chapterContent
						? `The content of the chapter is:\n${chapterContent}\n`
						: "",
					`Your student is trying to learn the learning objective "${data.loName}"`,
					`which is defined as "${data.loDescription}".\n`,
					`They were asked the question "${data.questionText}"\n`,
					`They answered "${data.answerText}"\n`,
					`To improve their knowledge, they were given the next step: "${stepText}"\n`,
					"Please give them information to accomplish this next step that will improve their understanding of the learning objective.",
					"The student can only read markdown-formatted text.",
				].join(" "),
			},
		],
		response_format: zodResponseFormat(LessonResponse, "event"),
	});
	const message = completion.choices[0].message;
	const parsed = LessonResponse.safeParse(JSON.parse(message.content ?? "[]"));
	if (!parsed.success) {
		console.error(parsed.error);
		return null;
	}
	const insert = updateDBLesson(answerId, step, parsed.data.text);
	return {
		rowid: insert.lastInsertRowid as number,
		text: parsed.data.text,
	};
}
