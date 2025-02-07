export const prerender = false;

import type { APIRoute } from "astro";
import { Database } from "bun:sqlite";
import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod";
import { z } from "zod";

const API_KEY =
	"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";

const LOEvent = z.object({
	learningObjectives: z.array(
		z.object({
			name: z.string(),
			description: z.string(),
		}),
	),
});

export const GET: APIRoute = async (context) => {
	const url = new URL(context.request.url);
	const chapter = z
		.string()
		.regex(/^\d+$/)
		.transform(Number)
		.safeParse(url.searchParams.get("chapterId"));
	if (chapter.success === false) {
		console.error(chapter.error);
		return new Response(
			JSON.stringify({ result: "error", error: "No chapterId provided" }),
			{ status: 400, headers: { "content-type": "application/json" } },
		);
	}
	const chapterId = chapter.data;

	const openai = new OpenAI({
		project: "proj_qW9zMOn6tfmYCRsAu2UJ18ja",
		apiKey: API_KEY,
	});
	const completion = await openai.chat.completions.create({
		model: "gpt-4o-mini",
		messages: [
			// { role: "system", content: "You are a professor who is teaching financial accounting." },
			{
				role: "user",
				content:
					"What are the learning objectives for chapter 1 of version 23e of Economics by Campbell McConnell, Stanley Brue and Sean Flynn?",
			},
		],
		response_format: zodResponseFormat(LOEvent, "event"),
	});
	const message = completion.choices[0].message;
	const events = LOEvent.parse(JSON.parse(message.content ?? "[]"));

	const db = new Database("data/aiteacher.db", { strict: true });
	db.exec("PRAGMA journal_mode = WAL;");

	const deleteQuery = db.prepare(
		"DELETE FROM learningObjectives WHERE chapterId = :chapterId and userId = 1",
	);
	const insertQuery = db.prepare(
		"INSERT INTO learningObjectives (userId, chapterId, name, description) VALUES (1, :chapterId, :name, :description)",
	);
	const updateLOs = db.transaction((los) => {
		deleteQuery.run({ chapterId });
		for (const lo of los) {
			insertQuery.run({
				chapterId,
				name: lo.name,
				description: lo.description,
			});
		}
	});
	updateLOs(events.learningObjectives);

	return new Response(JSON.stringify({ result: "ok" }), {
		headers: { "content-type": "application/json" },
	});
};
