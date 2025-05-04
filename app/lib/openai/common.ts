import { Latitude } from "@latitude-data/sdk";
import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod.mjs";
import { z } from "zod";
import { numericIdSchema } from "../apiHelpers";
import { getSession } from "../auth";
import db from "../db/db";

if (!process.env.REQUESTY_API_KEY) throw new Error("Missing REQUESTY_API_KEY");
if (!process.env.HELICONE_API_KEY) throw new Error("Missing HELICONE_API_KEY");
const provider = new OpenAI({
	apiKey: process.env.REQUESTY_API_KEY,
	baseURL: "https://gateway.helicone.ai/v1",
	defaultHeaders: {
		"Helicone-Auth": `Bearer ${process.env.HELICONE_API_KEY}`,
		"Helicone-Target-Url": "https://router.requesty.ai/v1",
	},
});
const model = process.env.LLM_MODEL || "gpt-4.1-mini";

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
	const session = await getSession();
	const start = new Date();
	const completion = await provider.chat.completions.create(
		{
			model,
			messages: [{ role: "user", content: prompt }],
			response_format: zodResponseFormat(responseType, "x"),
			temperature: 0.5,
		},
		{
			headers: {
				"Helicone-Session-Id": session?.id,
				"Helicone-Session-Path": context.queryKey.join("/"),
			},
		},
	);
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
	const session = await getSession();
	const start = new Date();
	const completion = await provider.chat.completions.create(
		{
			model: "gpt-4.1-mini",
			messages: [{ role: "user", content: prompt }],
			temperature: 0.5,
		},
		{
			headers: {
				"Helicone-Session-Id": session?.id,
				"Helicone-Session-Path": context.queryKey.join("/"),
			},
		},
	);
	const message = completion.choices[0].message;
	const end = new Date();

	await db
		.insertInto("llmApicallLog")
		.values({
			provider: process.env.LLM_MODEL ?? "unknown",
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

const env = z
	.object({
		LATITUDE_API_KEY: z.string(),
		LATITUDE_PROJECT_ID: numericIdSchema,
	})
	.parse(process.env);
export const latitude = new Latitude(env.LATITUDE_API_KEY, {
	projectId: env.LATITUDE_PROJECT_ID,
});
