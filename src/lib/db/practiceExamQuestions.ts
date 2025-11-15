import { sql } from "kysely";
import OpenAI from "openai";
import { notifyBugsnag } from "../../../postgres/utils";
import { toError } from "../errors";
import db from "./db";

// Lazy initialization of OpenAI client
let openai: OpenAI | null = null;

function getOpenAIClient(): OpenAI {
	if (!openai) {
		if (!process.env.OPENAI_API_KEY) {
			throw new Error(
				"OPENAI_API_KEY environment variable is required for embedding generation",
			);
		}
		openai = new OpenAI({
			apiKey: process.env.OPENAI_API_KEY,
		});
	}
	return openai;
}

async function generateEmbedding(text: string): Promise<number[]> {
	// In test mode, return mock embeddings
	if (!process.env.OPENAI_API_KEY && process.env.NODE_ENV === "test") {
		return Array.from({ length: 1536 }, () => Math.random() - 0.5);
	}

	try {
		const client = getOpenAIClient();
		const response = await client.embeddings.create({
			model: "text-embedding-3-small",
			input: text,
			dimensions: 1536,
		});

		return response.data[0].embedding;
	} catch (error) {
		notifyBugsnag("Error generating embedding:", toError(error));
		throw new Error("Failed to generate embedding");
	}
}

/**
 * Search for similar practice exam questions using vector similarity
 * @param text - The text to search for similar questions
 * @param titleId - The title ID to filter questions by
 * @param limit - Maximum number of results to return (default: 5)
 * @returns Array of similar questions with similarity scores
 */
export async function searchSimilarQuestions(
	text: string,
	titleId: number,
	limit = 5,
) {
	const embedding = await generateEmbedding(text);
	return db
		.selectFrom("practiceExamQuestions")
		.selectAll()
		.select(
			sql<number>`1 - (embedding <=> ${JSON.stringify(embedding)}::vector)`.as(
				"similarity",
			),
		)
		.where("titleId", "=", titleId)
		.where("embedding", "is not", null)
		.orderBy("similarity", "desc")
		.limit(limit)
		.execute();
}

export async function updateQuestionEmbedding(
	questionId: number,
	questionText: string,
): Promise<void> {
	const embedding = await generateEmbedding(questionText);
	await db
		.updateTable("practiceExamQuestions")
		.set({
			embedding: sql`${JSON.stringify(embedding)}::vector`,
			updatedAt: new Date(),
		})
		.where("id", "=", questionId)
		.execute();
}

export async function createPracticeExamQuestion(data: {
	titleId: number;
	questionText: string;
	answerA: string;
	answerB: string;
	answerC: string;
	answerD: string;
	answerE: string;
	correctAnswer: number[];
}) {
	const embedding = await generateEmbedding(data.questionText);
	return db
		.insertInto("practiceExamQuestions")
		.values({
			...data,
			embedding: sql`${JSON.stringify(embedding)}::vector`,
			updatedAt: new Date(),
		})
		.returningAll()
		.executeTakeFirst();
}
