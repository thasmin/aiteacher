import { sql } from "bun";
import { encoding_for_model } from "tiktoken";
import { generateEmbedding } from "./common";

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
