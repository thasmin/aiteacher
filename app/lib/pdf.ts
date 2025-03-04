import * as pdfParse from "pdf-parse";
import OpenAI from "openai";

const openai = new OpenAI({
	apiKey: process.env.OPENAI_API_KEY,
});

/**
 * Generate embeddings for text content using OpenAI
 * @param text The text to generate embeddings for
 * @returns Vector embedding
 */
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
