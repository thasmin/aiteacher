import { z } from "zod";
import openai from "./common";
import { zodResponseFormat } from "openai/helpers/zod";

const responseSchema = z.object({
	title: z.string().describe("The title of the webpage or document"),
	content: z
		.string()
		.describe("The formatted markdown content extracted from the URL"),
	sections: z
		.array(
			z.object({
				heading: z.string().describe("Section heading"),
				content: z.string().describe("Section content in markdown format"),
			}),
		)
		.describe("The content broken down into logical sections"),
});

export const convertUrlToMarkdown = async (url: string) => {
	const systemPrompt = `You are an AI assistant that extracts content from URLs and converts it to well-formatted markdown.
  
Your task is to:
1. Extract the primary content from the provided URL
2. Convert it to clean, well-formatted markdown
3. Preserve the original structure and meaning
4. Remove advertisements, navigation elements, footers, and other non-content elements
5. Organize content into logical sections with proper headings
6. Include lists, tables, and code blocks as appropriate
7. Return the content in a structured format that can be stored and searched

Respond with a JSON object containing the title, full markdown content, and sections.`;

	try {
		const completion = await openai.chat.completions.create({
			model: "o3-mini",
			messages: [
				{
					role: "system",
					content: systemPrompt,
				},
				{
					role: "user",
					content: `Please extract content from this URL and convert it to markdown: ${url}`,
				},
			],
			response_format: { type: "json_object" },
		});

		const responseText = completion.choices[0].message.content;
		if (!responseText) throw new Error("Empty response from OpenAI");
		return responseSchema.parse(responseText);
	} catch (error) {
		console.error("Error converting URL to markdown:", error);
		throw new Error(
			`Failed to convert URL to markdown: ${error instanceof Error ? error.message : "Unknown error"}`,
		);
	}
};
