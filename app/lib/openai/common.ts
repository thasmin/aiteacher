import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod.mjs";
import type { z } from "zod";
import db from "../db/db";

const llmProvider = process.env.LLM_PROVIDER;
if (!llmProvider)
	throw new Error("Missing LLM provider in environment variables");
if (llmProvider !== "requesty" && llmProvider !== "openai") {
	throw new Error("LLM provider must be either 'requesty' or 'openai'");
}

let provider: OpenAI | null = null;
let model = "";
if (llmProvider === "openai") {
	if (!process.env.OPENAI_API_KEY) throw new Error("Missing OpenAI API Key");
	if (!process.env.OPENAI_PROJECT) throw new Error("Missing OpenAI project");
	provider = new OpenAI({
		project: process.env.OPENAI_PROJECT,
		apiKey: process.env.OPENAI_API_KEY,
	});
	model = process.env.OPENAI_MODEL || "gpt-4.1-mini";
}
if (llmProvider === "requesty") {
	if (!process.env.REQUESTY_API_KEY)
		throw new Error("Missing Requesty API Key");
	provider = new OpenAI({
		apiKey: process.env.REQUESTY_API_KEY,
		baseURL: "https://router.requesty.ai/v1",
		defaultHeaders: { Authorization: `Bearer ${process.env.REQUESTY_API_KEY}` },
	});
	model = process.env.REQUESTY_MODEL || "gpt-4.1-mini";
}
if (!provider) throw new Error("Missing LLM provider in environment variables");

interface Context {
	userId: string;
	queryKey: unknown[];
}

export async function callOpenAI<T>(
	prompt: string,
	responseType: z.ZodType<T>,
	context: Context,
) {
	if (!provider)
		throw new Error("Missing LLM provider in environment variables");
	const start = new Date();
	const completion = await provider.chat.completions.create({
		model,
		messages: [{ role: "user", content: prompt }],
		response_format: zodResponseFormat(responseType, "x"),
		temperature: 0.5,
	});
	const message = completion.choices[0].message;
	const end = new Date();

	await db
		.insertInto("llmApicallLog")
		.values({
			provider: "requesty",
			model,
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
	if (!provider)
		throw new Error("Missing LLM provider in environment variables");
	const start = new Date();
	const completion = await provider.chat.completions.create({
		model: "gpt-4.1-mini",
		messages: [{ role: "user", content: prompt }],
		temperature: 0.5,
	});
	const message = completion.choices[0].message;
	const end = new Date();

	await db
		.insertInto("llmApicallLog")
		.values({
			provider: llmProvider ?? "unknown",
			model,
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
