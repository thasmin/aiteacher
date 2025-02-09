export const prerender = false;

import type { APIRoute } from "astro";
import { z } from "zod";
import getAnswerFeedback from "../lib/openai/getAnswerFeedback";

export const GET: APIRoute = async (context) => {
	const url = new URL(context.request.url);
	const answerIdParam = z
		.string()
		.regex(/^\d+$/)
		.transform(Number)
		.safeParse(url.searchParams.get("answerId"));
	if (answerIdParam.success === false) {
		console.error(answerIdParam.error);
		return new Response(
			JSON.stringify({ result: "error", error: "No answerId provided" }),
			{ status: 400, headers: { "content-type": "application/json" } },
		);
	}
	await getAnswerFeedback(answerIdParam.data);
	return new Response(JSON.stringify({ result: "ok" }), {
		headers: { "content-type": "application/json" },
	});
};
