import { sql } from "bun";
import { zodResponseFormat } from "openai/helpers/zod.mjs";
import { z } from "zod";
import { withSession } from "../utils";
import openai from "./common";

export default function createEvaluationWithSession(evalId: number) {
	return withSession(createEvaluation)(evalId);
}

interface QuestionData {
	question_id: number;
	question_text: string;
	type: "multiple_choice" | "short_answer";
	answer_id: number;
	answer_text: string;
	score: number;
	feedback: string;
}

export async function createEvaluation(
	session: { userId: number },
	evalId: number,
) {
	const chapters = await sql`
    SELECT c.num chapter_num, c.name chapter_name, t.id title_id, t.name title_name, author, lo.name lo_name, lo.description lo_description
    FROM evaluations e
    JOIN learning_objectives lo on e.lo_id = lo.id
    JOIN chapters c ON lo.chapter_id = c.id
    JOIN titles t ON c.title_id = t.id
    WHERE e.id = ${evalId} AND e.user_id = ${session.userId}`;
	if (chapters.length === 0)
		throw new Error("createEvaluation: No chapter found");
	const chapter = chapters[0];

	const answerCount: { q_count: number; a_count: number }[] = await sql`
		SELECT COUNT(q.id) q_count, COUNT(a.id) a_count
		FROM questions q LEFT JOIN answers a ON a.question_id = q.id
		WHERE q.eval_id = ${evalId}
	`;
	if (answerCount[0].q_count !== answerCount[0].a_count)
		throw new Error("createEvaluation: At least one question not answered");

	const questions: QuestionData[] = await sql`
    SELECT q.id question_id, q.text question_text, q.type,
			a.id answer_id, a.answer_text, a.score, a.feedback
    FROM questions q JOIN answers a ON q.id = a.question_id
    WHERE q.eval_id = ${evalId} ORDER BY q.id`;

	const answerDescription = (qd: QuestionData) => {
		const output: string[] = [
			`The student was asked a ${qd.type.replace("_", " ")} question "${qd.question_text}" and`,
		];
		if (qd.type === "multiple_choice")
			output.push(
				qd.score === 100 ? "answered correctly" : "answered incorrectly",
			);
		else if (qd.type === "short_answer")
			output.push(
				`gave the answer "${qd.answer_text}", received a score of ${qd.score}, and got the feedback "${qd.feedback}"`,
			);
		else throw new Error("createEvaluation: Unknown question type");
		return output.join(" ");
	};
	const content = questions.map(answerDescription);
	console.log("content", content);

	const responseType = z.object({
		score: z.number(),
		lessonMarkdown: z.string(),
	});
	const completion = await openai.chat.completions.create({
		model: "o3-mini",
		messages: [
			{
				role: "user",
				content: [
					`You're teaching chapter ${chapter.chapter_num} of ${chapter.title_name} by ${chapter.author}.\n`,
					`Your student is trying to learn the learning objective "${chapter.lo_name}"`,
					`which is defined as "${chapter.lo_description}".\n`,
					"They were asked some questions to test their knowledge of the learning objective.",
					...content,
					"Please give an score from 60 to 100 that represents their knowledge of the learning objective.",
					"To create this score, each correct multiple choice question is scored as 100 and each incorrect multiple choice question is scored as 60.",
					"Combine the scores of each multiple choice question and short answer question to create the final score.",
					"Short answer questions should count five times towards the final score.",
					"Please create a lesson with the information necessary to master the learning objective.",
					"The student can only read markdown-formatted text. Do not include next steps in the lesson.",
					"Please start the lesson by identifying what the student got wrong ",
					"and proceed with the information necessary for the student to get the next question right.",
					"Assume the student has read the chapter and knows the content.",
				].join(" "),
			},
		],
		response_format: zodResponseFormat(responseType, "event"),
	});
	const message = completion.choices[0].message;
	const parsed = responseType.safeParse(JSON.parse(message.content ?? "{}"));
	console.log("parsed", parsed);
	if (!parsed.success) {
		console.error(parsed.error);
		return null;
	}
	await sql`
    UPDATE evaluations
    SET graded_at = CURRENT_TIMESTAMP, score = ${parsed.data.score}, lesson = ${parsed.data.lessonMarkdown}
    WHERE id = ${evalId}`;
}
