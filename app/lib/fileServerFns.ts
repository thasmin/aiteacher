import { createServerFn } from "@tanstack/start";
import { getCookie } from "@tanstack/start/server";
import { getSession } from "./utils";
import { sql } from "bun";
import { uploadFileToS3, type UploadedFile } from "./s3";
import { generateEmbedding } from "./pdf";
import { z } from "zod";

export interface UploadFileResult {
	success: boolean;
	fileId: number;
	file: UploadedFile;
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
			const contentText: string | null = null;
			const contentEmbedding: number[] | null = null;
			/*
			if (file.type === "application/pdf") {
				try {
					console.log(`Processing PDF ${uploadedFile.fileName}`);
					contentEmbedding = await generateEmbedding(contentText);
					await sql`
						UPDATE files
						SET content_text = ${contentText}, content_embedding = ${contentEmbedding}
						WHERE filename = ${uploadedFile.fileName}
					`;
					console.log(`Successfully processed PDF ${uploadedFile.fileName}`);
				} catch (processingError) {
					console.error("Error processing PDF:", processingError);
				}
			}
			*/

			// Insert file record
			const result = await sql`
				INSERT INTO files (
					user_id, 
					filename, 
					original_name, 
					content_type, 
					size, 
					url,
					content_text,
					content_embedding
				) 
				VALUES (
					${session.userId}, 
					${uploadedFile.fileName}, 
					${uploadedFile.originalName}, 
					${uploadedFile.contentType}, 
					${uploadedFile.size}, 
					${uploadedFile.url},
					${contentText},
					${contentEmbedding}
				)
				RETURNING id
			`;

			return {
				success: true,
				fileId: result[0].id,
				file: uploadedFile,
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
}
export const getUserFiles = createServerFn({ method: "GET" }).handler(
	async () => {
		const session = await getSession(getCookie("aitSession"));
		if (!session) return { files: [] };
		const files: GetUserFilesResult[] = await sql`
      SELECT id, original_name, content_type, size, url, created_at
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
			})),
		};
	},
);

export interface SearchPDFResult {
	id: number;
	originalName: string;
	url: string;
	contentText: string;
	similarity: number;
}

export const searchPDFs = createServerFn({ method: "POST" })
	.validator(z.object({ query: z.string().min(1) }))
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
					id, original_name, url, content_text,
					1 - (content_embedding <=> ${queryEmbedding}) as similarity
				FROM files
				WHERE user_id = ${session.userId} AND content_embedding IS NOT NULL
				ORDER BY similarity DESC
				LIMIT 10
			`;

				return {
					results: results.map((r) => ({
						id: r.id,
						originalName: r.original_name,
						url: r.url,
						contentText: r.content_text || "",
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
