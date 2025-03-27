import { sql } from "bun";
import { encoding_for_model } from "tiktoken";
import openai from "./common";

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

export async function getResourceContent(query: string, maxTokens = 30000) {
	const queryEmbedding = await generateEmbedding(query);
	interface SectionResult {
		id: number;
		title: string;
		content: string;
		similarity: number;
	}
	const sectionResults: SectionResult[] = await sql`
		SELECT s.id, s.title, s.content,
			1 - (s.section_embedding <=> ${sql.unsafe(`'[${queryEmbedding}]'`)}) as similarity
		FROM resource_sections s
		WHERE s.section_embedding IS NOT NULL
		ORDER BY similarity DESC
		LIMIT 5
	`;

	const enc = encoding_for_model("text-davinci-003");
	let currentTokens = 0;
	const sectionContent: string[] = [];
	for (const section of sectionResults) {
		currentTokens += enc.encode(section.content).length;
		if (currentTokens > maxTokens) break;
		sectionContent.push(section.content);
	}
	return sectionContent;
}
