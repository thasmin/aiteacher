import { redirect } from "@tanstack/react-router";
import { notifyBugsnag } from "../../../postgres/utils";
import { getSession } from "../auth";
import { openai } from "./common";

interface Title {
	title: string;
	chapters: {
		title: string;
		description: string;
		assessmentQuestion: string;
		learningObjectives: {
			name: string;
			description: string;
		}[];
	}[];
}
export default async function generateTitle(titleName: string) {
	const session = await getSession();
	if (session?.role !== "admin") throw redirect({ to: "/" });
	if (titleName.trim().length === 0)
		throw new Error("generateTitle: Title name cannot be empty");

	const result = await openai.chat.completions.create({
		model: "gpt-4o-mini",
		messages: [
			{
				role: "system",
				content: `You are creating a comprehensive educational title/course structure. You must respond with valid JSON in this exact format:
				{"title": "<course title>", "chapters": [{"title": "<chapter title>", "description": "<chapter description>", "assessmentQuestion": "<assessment question>", "learningObjectives": [{"name": "<objective name>", "description": "<objective description>"}]}]}
				
				Course Title: ${titleName}
				
				Create a complete course structure with 4-6 chapters. Each chapter should have:
				- A descriptive title
				- A detailed description
				- An assessment question to gauge prior knowledge
				- 3-5 specific learning objectives with descriptions
				
				Make the content comprehensive and educational.`,
			},
		],
		temperature: 0.7,
		response_format: { type: "json_object" },
	});

	const content = result.choices[0]?.message?.content;
	if (!content) {
		notifyBugsnag("generateTitle: No response from OpenAI");
		throw new Error("generateTitle: No response from OpenAI");
	}

	let parsed: Title;
	try {
		parsed = JSON.parse(content) as Title;
	} catch (error) {
		notifyBugsnag("generateTitle: Invalid JSON response", error);
		throw new Error("generateTitle: Invalid JSON response from OpenAI");
	}

	if (!parsed.title || !parsed.chapters) {
		notifyBugsnag("generateTitle: Missing fields in response");
		throw new Error("generateTitle: Missing title or chapters in response");
	}

	return parsed;
}
