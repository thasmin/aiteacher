import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod.mjs";
import type { z } from "zod";
import db from "../db/db";

if (!process.env.OPENAI_API_KEY) throw new Error("Missing OpenAI API Key");
if (!process.env.OPENAI_PROJECT) throw new Error("Missing OpenAI project");
const openai = new OpenAI({
	project: process.env.OPENAI_PROJECT,
	apiKey: process.env.OPENAI_API_KEY,
});

interface Context {
	userId: string;
	queryKey: unknown[];
}

export async function callOpenAI<T>(
	prompt: string,
	responseType: z.ZodType<T>,
	context: Context,
) {
	const start = new Date();
	const completion = await openai.chat.completions.create({
		model: "gpt-4.1-mini",
		messages: [{ role: "user", content: prompt }],
		response_format: zodResponseFormat(responseType, "x"),
		temperature: 0.5,
	});
	const message = completion.choices[0].message;
	const end = new Date();

	await db
		.insertInto("llmApicallLog")
		.values({
			provider: "openai",
			model: "gpt-4.1-mini",
			startAt: start,
			endAt: end,
			userId: context.userId,
			queryKey: JSON.stringify(context.queryKey),
			inputTokens: completion.usage?.prompt_tokens || null,
			outputTokens: completion.usage?.completion_tokens || null,
			prompt: prompt,
			response: message.content || "",
		})
		.execute();

	return responseType.parse(JSON.parse(message.content ?? "{}"));
}

export async function callOpenAIUnparsed<T>(prompt: string, context: Context) {
	const start = new Date();
	const completion = await openai.chat.completions.create({
		model: "gpt-4.1-mini",
		messages: [{ role: "user", content: prompt }],
		temperature: 0.5,
	});
	const message = completion.choices[0].message;
	const end = new Date();

	await db
		.insertInto("llmApicallLog")
		.values({
			provider: "openai",
			model: "gpt-4.1-mini",
			startAt: start,
			endAt: end,
			userId: context.userId,
			queryKey: JSON.stringify(context.queryKey),
			inputTokens: completion.usage?.prompt_tokens || null,
			outputTokens: completion.usage?.completion_tokens || null,
			prompt: prompt,
			response: message.content || "",
		})
		.execute();

	return message.content ?? "";
}

export async function generateEmbedding(text: string): Promise<number[]> {
	try {
		// Truncate text if it's too large (OpenAI has token limits)
		const truncatedText = text.slice(0, 100000);
		const response = await openai.embeddings.create({
			model: "text-embedding-3-small",
			input: truncatedText,
			encoding_format: "float",
		});
		return response.data[0].embedding;
	} catch (error) {
		console.error("Error generating embedding:", error);
		throw new Error(
			`Failed to generate embedding: ${error instanceof Error ? error.message : String(error)}`,
		);
	}
}
