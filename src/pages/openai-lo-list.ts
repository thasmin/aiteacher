import type { APIRoute } from "astro";
import { Database } from "bun:sqlite";
import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod";
import { z } from "zod";
import { getChapterContent } from "../lib/utils";
import getLOs from "../lib/openai/getLOs";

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
	const chapterParam = z
		.string()
		.regex(/^\d+$/)
		.transform(Number)
		.safeParse(url.searchParams.get("chapterId"));
	if (chapterParam.success === false) {
		console.error(chapterParam.error);
		return new Response(
			JSON.stringify({ result: "error", error: "No chapterId provided" }),
			{ status: 400, headers: { "content-type": "application/json" } },
		);
	}
	const chapterId = chapterParam.data;
	await getLOs(chapterId);

	return new Response(JSON.stringify({ result: "ok" }), {
		headers: { "content-type": "application/json" },
	});
};
