export const prerender = false;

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

export async function GET() {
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
	const parsed = JSON.parse(message.content ?? "[]");
	return new Response(JSON.stringify(parsed, null, 2), {
		headers: { "content-type": "application/json" },
	});
}
