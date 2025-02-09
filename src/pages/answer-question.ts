export const prerender = false;

import { Database } from "bun:sqlite";
import type { APIRoute } from "astro";
import { z } from "zod";
import getAnswerFeedback from "../lib/openai/getAnswerFeedback";

const FormData = z.object({
	questionId: z.string().regex(/^\d+$/).transform(Number),
	answer: z.string().nonempty(),
});

export const POST: APIRoute = async (context) => {
	const formData = FormData.safeParse(
		Object.fromEntries(await context.request.formData()),
	);
	if (!formData.success) {
		console.error(formData.error);
		return new Response("Error parsing form data", { status: 400 });
	}
	const { questionId, answer } = formData.data;

	const db = new Database("data/aiteacher.db", { strict: true });
	db.exec("PRAGMA journal_mode = WAL;");
	const insertAnswer = db.transaction((questionId, answer) => {
		db.exec("DELETE FROM answers WHERE questionId = ?", [questionId]);
		const result = db.run(
			"INSERT INTO answers(questionId, userId, text) VALUES(?, 1, ?)",
			[questionId, answer],
		);
		return result.lastInsertRowid;
	});
	const answerId = insertAnswer(questionId, answer);
	await getAnswerFeedback(answerId);
	return context.redirect(`/feedback?answerId=${answerId}`);
};
