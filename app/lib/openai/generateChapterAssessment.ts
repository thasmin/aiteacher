import { getCookie } from "@tanstack/react-start/server";
import { sql } from "bun";
import { zodResponseFormat } from "openai/helpers/zod.mjs";
import { z } from "zod";
import { getSession } from "../utils";
import openai from "./common";

interface Chapter {
	chapter_num: number;
	chapter_name: string;
	question: string;
	title_id: number;
	title_name: string;
	author: string;
}

interface QuestionData {
	chapter_id: number;
	question: string;
	answer_id: number;
	answer_text: string;
	score: number;
	feedback: string;
}

export default async function createChapterAssessment(
	chapterId: number,
	answer: string,
) {
	const session = await getSession(getCookie("aitSession"));
	if (!session) throw new Error("createChapterAssessment: No session found");
	const chapters: Chapter[] = await sql`
    SELECT c.num chapter_num, c.name chapter_name, c.question, c.title_id, t.name title_name, author
    FROM chapters c JOIN titles t ON c.title_id = t.id
    WHERE c.id = ${chapterId}`;
	if (chapters.length === 0)
		throw new Error("createChapterAssessment: No chapter found");
	const chapter = chapters[0];

	const content = [
		`A student is studying from a book to take a final exam on ${chapter.title_name} by ${chapter.author}.`,
		`They are studying chapter ${chapter.chapter_num} called ${chapter.chapter_name}.`,
		`To gauge how much they know about this chapter, they are asked the question: "${chapter.question}".`,
		`Their answer is: ${answer}`,
		"Please grade their answer using a score between 60 and 100, and identify learning objectives for their future studies.",
		"The learning objectives should be distinct and actionable. They should be specific to the chapter and the student's knowledge.",
		"Each learning objective should be given a score from 60 to 100 indicating how much the student already understands based on their answer.",
		"When the student masters all of the learning objectives, they should be able to get all of the final exam questions on this chapter's topic correctly.",
		"Assume the student will be motivated to master the learning objectives, and be respectful of their time by minimizing the number of learning objectives and the amount of content they cover.",
		"For each learning objective, please create a lesson with the information that the student needs to master the learning objective.",
		"Please start the lesson by identifying what the student got wrong ",
		"and proceed with the information necessary for the student to get the next question right.",
		"The student can only read markdown-formatted text. Do not include next steps in the lesson.",
	].join("\n");

	const responseType = z.object({
		score: z.number(),
		learningObjectives: z.array(
			z.object({
				name: z.string(),
				description: z.string(),
				score: z.number(),
				initialLesson: z.string(),
			}),
		),
	});
	const completion = await openai.chat.completions.create({
		model: "o3-mini",
		messages: [{ role: "user", content }],
		response_format: zodResponseFormat(responseType, "event"),
	});
	const message = completion.choices[0].message;
	const parsed = responseType.parse(JSON.parse(message.content ?? "{}"));
	console.log("parsed", parsed);
	await sql.begin(async (tx) => {
		await tx`DELETE FROM chapter_assessments WHERE chapter_id = ${chapterId} AND user_id = ${session.userId}`;
		await tx`
    INSERT INTO chapter_assessments(chapter_id, user_id, answer, score)
    VALUES(${chapterId}, ${session.userId}, ${answer}, ${parsed.score})
    RETURNING id`;
		await Promise.all(
			parsed.learningObjectives.map(
				(lo, ndx) => sql`
  INSERT INTO learning_objectives(chapter_id, user_id, num, name, description, initial_lesson)
  VALUES(${chapterId}, ${session.userId}, ${ndx}, ${lo.name}, ${lo.description}, ${lo.initialLesson})
  `,
			),
		);
	});
}
