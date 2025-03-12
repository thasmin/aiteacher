import { Readability } from "@mozilla/readability";
import { JSDOM } from "jsdom";
import turndown from "turndown";
import openai from "./common";

export const convertUrlToMarkdown = async (url: string) => {
	try {
		const html = await fetch(url).then((resp) => resp.text());
		const stripped = html
			.replace(/<style[\s\S]*?<\/style>/g, "")
			.replace(/<script[\s\S]*?<\/script>/g, "");
		const dom = new JSDOM(stripped);
		const readable = new Readability(dom.window.document).parse();
		const content = readable?.content;
		const markdown = new turndown().turndown(content);
		const systemPrompt = `Please reformat the following markdown text to optimize it for retrieval-augmented generation (RAG):
1. Divide the content using second-level (##) headings as natural section breaks
2. Ensure each section contains complete, self-contained information
3. If sections are too long (over 2000 characters), split them further with meaningful subheadings
4. If sections are too short, consider merging related concepts
5. Maintain all original information and context
6. Preserve the hierarchical structure of headings (# for main title, ## for major sections, ### for subsections)
7. Remove any redundant or duplicate content
8. Standardize heading format for consistent retrieval`;
		const completion = await openai.chat.completions.create({
			model: "o3-mini",
			messages: [
				{ role: "system", content: systemPrompt },
				{
					role: "user",
					content: `Please reformat this markdown:\n\n${markdown}`,
				},
			],
		});
		console.log(completion);
		const reformatted = completion.choices[0].message.content;
		return { title: dom.window.document.title, content: reformatted };
	} catch (error) {
		throw new Error(
			`Failed to convert URL to markdown: ${error instanceof Error ? error.message : "Unknown error"}`,
		);
	}
};
