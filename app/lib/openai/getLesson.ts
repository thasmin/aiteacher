import { zodResponseFormat } from "openai/helpers/zod";
import { z } from "zod";
import openai from "./common";
import { getDBLesson, updateDBLesson } from "../db/lesson";
import { getChapterContent } from "../utils";

const LessonResponse = z.object({
	text: z.string(),
});

export default async function getLesson(
	userId,
	answerId: number,
	step: number,
) {
	const data = await getDBLesson(userId, answerId, step);
	if (!data) {
		console.error("No answer found");
		return null;
	}
	console.log("next steps", typeof data.next_steps);
	const stepText = data.next_steps[step];
	if (!stepText) {
		console.error("Step not found");
		return null;
	}
	if (data.lesson_text && data.lesson_text.length > 0)
		return {
			id: data.lesson_id,
			text: data.lesson_text,
		};

	const chapterContent = await getChapterContent({
		titleId: data.title_id,
		num: data.chapter_num,
	});
	const completion = await openai.chat.completions.create({
		model: "gpt-4o-mini",
		messages: [
			{
				role: "user",
				content: [
					`You're teaching chapter ${data.chapter_num} of ${data.title_name} by ${data.author}.\n`,
					chapterContent
						? `The content of the chapter is:\n${chapterContent}\n`
						: "",
					`Your student is trying to learn the learning objective "${data.lo_name}"`,
					`which is defined as "${data.lo_description}".\n`,
					`They were asked the question "${data.question_text}"\n`,
					`They answered "${data.answer_text}"\n`,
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
	const lessonId = await updateDBLesson(
		userId,
		answerId,
		step,
		parsed.data.text,
	);
	return {
		id: lessonId,
		text: parsed.data.text,
	};
}
