import { z } from "zod";
import { getSession } from "../auth";
import db from "../db/db";
import { callOpenAI } from "./common";

interface Chapter {
	chapterNum: number;
	chapterName: string;
	question: string;
	titleId: number;
	titleName: string;
	author: string;
}

interface QuestionData {
	chapterId: number;
	question: string;
	answerId: number;
	answerText: string;
	score: number;
	feedback: string;
}

export default async function createChapterAssessment(
	chapterId: number,
	answer: string,
) {
	const session = await getSession();
	if (!session) throw new Error("createChapterAssessment: No session found");
	const chapters = await db
		.selectFrom("chapters as c")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.select([
			"c.num as chapterNum",
			"c.name as chapterName",
			"c.question",
			"c.titleId",
			"t.name as titleName",
			"author",
		])
		.where("c.id", "=", chapterId)
		.execute();
	if (chapters.length === 0)
		throw new Error("createChapterAssessment: No chapter found");
	const chapter = chapters[0];

	const content = [
		`A student is studying from a book to take a final exam on ${chapter.titleName} by ${chapter.author}.`,
		`They are studying chapter ${chapter.chapterNum} called ${chapter.chapterName}.`,
		`To gauge how much they know about this chapter, they are asked the question: "${chapter.question}".`,
		`Their answer is: ${answer}`,
		"Please grade their answer using a score between 60 and 100, and identify learning objectives for their future studies.",
		"The learning objectives should be distinct and actionable. They should be specific to the chapter and the student's knowledge.",
		"Each learning objective should be given a score from 60 to 100 indicating how much the student already understands based on their answer.",
		"When the student masters all of the learning objectives, they should be able to get all of the final exam questions on this chapter's topic correctly.",
		"Assume the student will be motivated to master the learning objectives, and be respectful of their time by minimizing the number of learning objectives and the amount of content they cover.",
		"For each learning objective, please create a lesson with the information that the student needs to master the learning objective.",
		"Please start the lesson by identifying what the student got wrong ",
		"and proceed with the information necessary for the fully learn the learning objective.",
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
	const parsed = await callOpenAI(content, responseType, {
		userId: session.userId,
		queryKey: ["createChapterAssessment", chapterId],
	});
	// Use a transaction
	await db.transaction().execute(async (trx) => {
		// Delete existing chapter assessments
		await trx
			.deleteFrom("chapterAssessments")
			.where("chapterId", "=", chapterId)
			.where("userId", "=", session.userId)
			.execute();

		// Insert new chapter assessment
		await trx
			.insertInto("chapterAssessments")
			.values({
				chapterId,
				userId: session.userId,
				answer,
				score: parsed.score,
			})
			.execute();

		// Insert learning objectives
		for (let i = 0; i < parsed.learningObjectives.length; i++) {
			const lo = parsed.learningObjectives[i];
			await trx
				.insertInto("learningObjectives")
				.values({
					chapterId,
					userId: session.userId,
					num: i,
					name: lo.name,
					description: lo.description,
					initialLesson: lo.initialLesson,
				})
				.execute();
		}
	});
}
