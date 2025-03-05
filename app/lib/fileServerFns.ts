import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { getSession } from "./utils";
import { sql } from "bun";
import { uploadFileToS3, type UploadedFile } from "./s3";
import { generateEmbedding } from "./pdf";
import { z } from "zod";

export interface UploadFileResult {
	success: boolean;
	fileId: number;
	file: UploadedFile;
	markdownNeeded?: boolean;
}
export const uploadFile = createServerFn({
	method: "POST",
})
	.validator((data: unknown) => {
		if (!(data instanceof FormData)) throw new Error("Invalid form data");
		const file = data.get("file");
		if (!file || !(file instanceof File)) throw new Error("No file provided");
		if (file.type !== "application/pdf")
			throw new Error("Only PDF files are allowed");
		return { file };
	})
	.handler(async ({ data: { file } }): Promise<UploadFileResult> => {
		const session = await getSession(getCookie("aitSession"));
		if (!session) throw new Error("Unauthorized: No session found");
		try {
			const uploadedFile = await uploadFileToS3(file);
			const contentEmbedding: number[] | null = null;

			// Insert file record
			const result = await sql`
				INSERT INTO files (
					user_id, 
					filename, 
					original_name, 
					content_type, 
					size, 
					url,
					markdown_content,
					content_embedding
				) 
				VALUES (
					${session.userId}, 
					${uploadedFile.fileName}, 
					${uploadedFile.originalName}, 
					${uploadedFile.contentType}, 
					${uploadedFile.size}, 
					${uploadedFile.url},
					null,
					${contentEmbedding}
				)
				RETURNING id
			`;

			return {
				success: true,
				fileId: result[0].id,
				file: uploadedFile,
				markdownNeeded: true,
			};
		} catch (error) {
			console.error("Error uploading file:", error);
			throw new Error(
				`Error uploading file: ${error instanceof Error ? error.message : "Unknown error"}`,
			);
		}
	});

interface GetUserFilesResult {
	id: number;
	original_name: string;
	content_type: string;
	size: number;
	url: string;
	created_at: string;
	markdown_content: string | null;
}

export const getUserFiles = createServerFn({ method: "GET" }).handler(
	async () => {
		const session = await getSession(getCookie("aitSession"));
		if (!session) return { files: [] };
		const files: GetUserFilesResult[] = await sql`
      SELECT id, original_name, content_type, size, url, created_at, markdown_content
      FROM files 
      WHERE user_id = ${session.userId}
      ORDER BY created_at DESC
    `;
		return {
			files: files.map((f) => ({
				id: f.id,
				originalName: f.original_name,
				contentType: f.content_type,
				size: f.size,
				url: f.url,
				createdAt: f.created_at,
				hasMarkdown: f.markdown_content !== null,
			})),
		};
	},
);

export interface SearchPDFResult {
	id: number;
	originalName: string;
	url: string;
	markdownContent: string;
	similarity: number;
}

export const searchPDFs = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		if (typeof data !== "object" || !data || !("query" in data)) {
			throw new Error("Query is required");
		}
		const { query } = data as { query: string };
		if (typeof query !== "string" || query.trim().length === 0) {
			throw new Error("Query must be a non-empty string");
		}
		return { query };
	})
	.handler(
		async ({ data: { query } }): Promise<{ results: SearchPDFResult[] }> => {
			const session = await getSession(getCookie("aitSession"));
			if (!session) {
				throw new Error("Unauthorized: No session found");
			}

			try {
				const queryEmbedding = await generateEmbedding(query);
				const results = await sql`
				SELECT 
					id, 
					original_name, 
					url, 
					markdown_content,
					1 - (content_embedding <=> ${sql.unsafe(`'[${queryEmbedding}]'`)}) as similarity
				FROM files
				WHERE 
					user_id = ${session.userId}
					AND content_embedding IS NOT NULL
					AND markdown_content IS NOT NULL
				ORDER BY similarity DESC
				LIMIT 10
			`;

				return {
					results: results.map((r) => ({
						id: r.id,
						originalName: r.original_name,
						url: r.url,
						markdownContent: r.markdown_content,
						similarity: r.similarity,
					})),
				};
			} catch (error) {
				console.error("Error searching PDFs:", error);
				throw new Error(
					`Error searching PDFs: ${error instanceof Error ? error.message : "Unknown error"}`,
				);
			}
		},
	);

export const addMarkdownToPdf = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		if (typeof data !== "object" || !data) {
			throw new Error("Invalid data");
		}

		const { fileId, markdown } = data as { fileId: number; markdown: string };

		if (typeof fileId !== "number" || !fileId) {
			throw new Error("File ID is required");
		}

		if (typeof markdown !== "string" || !markdown.trim()) {
			throw new Error("Markdown content is required");
		}

		return { fileId, markdown };
	})
	.handler(
		async ({ data: { fileId, markdown } }): Promise<{ success: boolean }> => {
			const session = await getSession(getCookie("aitSession"));
			if (!session) {
				throw new Error("Unauthorized: No session found");
			}

			try {
				// Check if file exists and belongs to the user
				const fileCheck = await sql`
				SELECT id, content_type FROM files
				WHERE id = ${fileId} AND user_id = ${session.userId}
			`;

				if (fileCheck.length === 0) {
					throw new Error("File not found or access denied");
				}

				if (fileCheck[0].content_type !== "application/pdf") {
					throw new Error("Only PDF files can have markdown content");
				}

				const embedding = await generateEmbedding(markdown);
				await sql`
					UPDATE files
					SET markdown_content = ${markdown}, content_embedding = ${sql.unsafe(`'[${embedding}]'`)}
					WHERE id = ${fileId} AND user_id = ${session.userId}
				`;
				return { success: true };
			} catch (error) {
				console.error("Error adding markdown:", error);
				throw new Error(
					`Error adding markdown: ${error instanceof Error ? error.message : "Unknown error"}`,
				);
			}
		},
	);
