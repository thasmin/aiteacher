import { getCookie } from "@tanstack/react-start/server";
import { sql } from "bun";
import { zodResponseFormat } from "openai/helpers/zod";
import { encoding_for_model } from "tiktoken";
import { z } from "zod";
import { getDBQuestions } from "../db/question";
import { generateEmbedding } from "../pdf";
import { getSession } from "../utils";
import openai from "./common";

export interface Question {
	id: number;
	text: string;
	type: "short_answer" | "multiple_choice";
	options: string[] | null;
	correctOption: number | null;
}

const MultipleChoiceQuestionEvent = z.object({
	question: z.object({
		text: z.string(),
		type: z.literal("multiple_choice"),
		options: z.array(z.string()),
		correctOption: z.number(),
	}),
});

const ShortAnswerQuestionEvent = z.object({
	question: z.object({
		text: z.string(),
		type: z.literal("short_answer"),
	}),
});

const QuestionEvent = z.object({
	short_answer: ShortAnswerQuestionEvent,
	multiple_choice: z.array(MultipleChoiceQuestionEvent),
});

export default async function getQuestions(loId: number): Promise<Question[]> {
	const session = await getSession(getCookie("aitSession"));
	if (!session) {
		console.error("error getting questions: no session found");
		return [];
	}

	const dbQuestions = await getDBQuestions(loId);
	if (!dbQuestions || dbQuestions.length === 0) {
		console.error("Error getting questions: no learning objective found");
		return [];
	}

	const data = dbQuestions[0];
	// The student needs to answer the question before getting a new one
	if (data.question_id && !data.score) {
		return dbQuestions
			.filter((q) => q.score === null)
			.map((q) => ({
				id: q.question_id,
				text: q.question_text,
				type: q.question_type,
				options: q.question_type === "multiple_choice" ? q.options : null,
				correctOption:
					q.question_type === "multiple_choice" ? q.correct_option : null,
			}));
	}

	interface LO {
		id: number;
		name: string;
		description: string;
	}
	const lo: LO | undefined = (
		await sql`SELECT lo.id, lo.name, lo.description FROM learning_objectives lo WHERE lo.id = ${loId}`
	)[0];
	if (!lo) throw new Error("Learning objective not found");

	const queryEmbedding = await generateEmbedding(
		`${lo.name}\n${lo.description}`,
	);
	interface SectionResult {
		id: number;
		title: string;
		content: string;
		similarity: number;
	}
	const sectionResults: SectionResult[] = await sql`
		SELECT s.id, s.title, s.content,
			1 - (s.section_embedding <=> ${sql.unsafe(`'[${queryEmbedding}]'`)}) as similarity
		FROM resource_sections s
		WHERE s.section_embedding IS NOT NULL
		ORDER BY similarity DESC
		LIMIT 5
	`;

	const enc = encoding_for_model("text-davinci-003");
	const maxTokens = 10000;
	let currentTokens = 0;
	const sectionContent: string[] = [];
	for (const section of sectionResults) {
		currentTokens += enc.encode(section.content).length;
		if (currentTokens > maxTokens) break;
		sectionContent.push(section.content);
	}

	const scoreMessage =
		data.score && data.feedback
			? `The student's last answer to a question for this learning objective received a score of ${data.score} and feedback of "${data.feedback}".`
			: "You don't know how much the student knows about this learning objective.";

	const content = [
		`You're teaching chapter ${data.chapter_num} of ${data.title_name} by ${data.author}.\n`,
		sectionContent
			? `Here is some relevant documentation:\n${sectionContent.join("\n")}\n`
			: "",
		`Your student is trying to learn the learning objective "${data.lo_name}"`,
		`which is defined as "${data.lo_description}".`,
		scoreMessage,
		"Please create enough multiple choice questions for this student to test their knowledge of the learning objective.",
		"In addition, please create one short answer question that covers the main points of the learning objective.",
		"For multiple choice questions, provide 3-4 options where only one is correct. Make the incorrect options plausible but clearly wrong upon careful consideration.",
	].join(" ");

	const completion = await openai.chat.completions.create({
		model: "o3-mini",
		messages: [{ role: "user", content }],
		response_format: zodResponseFormat(QuestionEvent, "questions"),
	});

	const message = completion.choices[0].message;
	const parsed = QuestionEvent.safeParse(JSON.parse(message.content ?? "[]"));
	if (!parsed.success) {
		console.error(`error getting questions: ${parsed.error}`);
		return [];
	}

	const results = [
		...parsed.data.multiple_choice.map((q) => q.question),
		parsed.data.short_answer.question,
	];
	const newQuestions: Question[] = [];
	for (const question of results) {
		const result: { id: number }[] = await sql`
			INSERT INTO questions(lo_id, user_id, text, type, options, correct_option)
			VALUES(
				${data.lo_id}, 
				${session.userId}, 
				${question.text}, 
				${question.type}, 
				${question.type === "multiple_choice" ? question.options : null}, 
				${question.type === "multiple_choice" ? question.correctOption : null}
			)
			RETURNING id
		`;
		newQuestions.push({
			id: result[0].id,
			text: question.text,
			type: question.type,
			options: question.type === "multiple_choice" ? question.options : null,
			correctOption:
				question.type === "multiple_choice" ? question.correctOption : null,
		});
	}
	return newQuestions;
}
