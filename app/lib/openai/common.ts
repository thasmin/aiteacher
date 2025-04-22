import { sql } from "bun";
import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod.mjs";
import type { z } from "zod";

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
	await sql`
		INSERT INTO llm_apicall_log(provider, model, start_at, end_at, user_id, query_key, input_tokens, output_tokens, prompt, response)
		VALUES(
		'openai', 'gpt-4.1-mini', ${start.toISOString()}, ${end.toISOString()},
		${context.userId}, ${JSON.stringify(context.queryKey)},
		${completion.usage?.prompt_tokens}, ${completion.usage?.completion_tokens},
		${prompt}, ${message.content}
		)`;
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
	await sql`
		INSERT INTO llm_apicall_log(provider, model, start_at, end_at, user_id, query_key, input_tokens, output_tokens, prompt, response)
		VALUES(
		'openai', 'gpt-4.1-mini', ${start.toISOString()}, ${end.toISOString()},
		${context.userId}, ${JSON.stringify(context.queryKey)},
		${completion.usage?.prompt_tokens}, ${completion.usage?.completion_tokens},
		${prompt}, ${message.content}
		)`;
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
