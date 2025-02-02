export const prerender = false;

import type { APIRoute } from "astro";
import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod";
import { z } from "zod";

const API_KEY =
	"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";

const LearnEvent = z.object({
	lesson: z.string(),
});

export const GET: APIRoute = async (context) => {
	const url = new URL(context.request.url);
	const feedback = url.searchParams.get("feedback");
	if (!feedback || feedback.length === 0) {
		return new Response("No feedback provided", { status: 400 });
	}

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
				content: [
					"You're teaching chapter 1 of version 23e of Economics by Campbell McConnell, Stanley Brue and Sean Flynn.",
					`Your student is trying to learn the learning objective "Microeconomics vs. Macroeconomics"`,
					`which is defined as "Students will differentiate between microeconomics and macroeconomics and understand their relevance in economic analysis.".`,
					`They were asked the question "Can you explain the main differences between microeconomics and macroeconomics and provide examples of topics that fall under each category?"`,
					`They answered "Microeconomics is the study of the decisions made by individual people and includes things like how people choose which groceries to buy or whether to go on vacation. Macroeconomics studies how governments can affect the broader economy and includes things like the affects of interest rate decisions made by the central bank."`,
					`They received feedback that they should "${feedback}".`,
					"Please provide a few paragraphs to teach this lesson.",
				].join(" "),
			},
		],
		response_format: zodResponseFormat(LearnEvent, "event"),
	});
	const message = completion.choices[0].message;
	const parsed = JSON.parse(message.content ?? "[]");
	return new Response(JSON.stringify(parsed, null, 2), {
		headers: { "content-type": "application/json" },
	});
};
