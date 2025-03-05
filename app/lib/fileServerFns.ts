import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { getSession } from "./utils";
import { sql } from "bun";
import { uploadFileToS3, type UploadedFile } from "./s3";
import { generateEmbedding } from "./pdf";
import { splitMarkdownBySecondHeading } from "./markdown";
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
				markdownContent: f.markdown_content,
				hasMarkdown: f.markdown_content !== null,
			})),
		};
	},
);

interface SectionResult {
	section_id: number;
	file_id: number;
	section_title: string;
	section_content: string;
	original_name: string;
	url: string;
	similarity: number;
}

interface FileResult {
	id: number;
	original_name: string;
	url: string;
	markdown_content: string | null;
	similarity: number;
}

export interface SearchPDFResult {
	sections: {
		sectionId: number;
		fileId: number;
		title: string;
		content: string;
		originalName: string;
		url: string;
		similarity: number;
	}[];
	files: {
		id: number;
		originalName: string;
		url: string;
		markdownContent: string | null;
		similarity: number;
	}[];
}

export const searchPDFs = createServerFn({ method: "POST" })
	.validator(z.object({ query: z.string() }))
	.handler(
		async ({ data: { query } }): Promise<{ results: SearchPDFResult }> => {
			const session = await getSession(getCookie("aitSession"));
			if (!session) {
				throw new Error("Unauthorized: No session found");
			}

			try {
				const queryEmbedding = await generateEmbedding(query);

				const sectionResults: SectionResult[] = await sql`
					SELECT 
						s.id as section_id,
						s.file_id,
						s.title as section_title,
						s.content as section_content,
						f.original_name,
						f.url,
						1 - (s.section_embedding <=> ${sql.unsafe(`'[${queryEmbedding}]'`)}) as similarity
					FROM file_sections s
					JOIN files f ON s.file_id = f.id
					WHERE f.user_id = ${session.userId} AND s.section_embedding IS NOT NULL
					ORDER BY similarity DESC
					LIMIT 7
				`;
				const sections = sectionResults.map((s) => ({
					sectionId: s.section_id,
					fileId: s.file_id,
					title: s.section_title,
					content: s.section_content,
					originalName: s.original_name,
					url: s.url,
					similarity: s.similarity,
				}));

				const fileResults: FileResult[] = await sql`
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
					LIMIT 3
				`;
				const files = fileResults.map((f) => ({
					id: f.id,
					originalName: f.original_name,
					url: f.url,
					markdownContent: f.markdown_content,
					similarity: f.similarity,
				}));

				return { results: { sections, files } };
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

				await sql.begin(async (tx) => {
					await tx`
						UPDATE files
						SET markdown_content = ${markdown}
						WHERE id = ${fileId} AND user_id = ${session.userId}
					`;

					const sections = splitMarkdownBySecondHeading(markdown);

					const fullEmbedding = await generateEmbedding(markdown);

					await tx`
						UPDATE files
						SET content_embedding = ${sql.unsafe(`'[${fullEmbedding}]'`)}
						WHERE id = ${fileId} AND user_id = ${session.userId}
					`;

					await tx`
						DELETE FROM file_sections
						WHERE file_id = ${fileId}
					`;

					for (let i = 0; i < sections.length; i++) {
						const section = sections[i];

						const sectionEmbedding = await generateEmbedding(
							`${section.title}\n${section.content}`,
						);

						await tx`
							INSERT INTO file_sections (
								file_id,
								title,
								content,
								section_order,
								section_embedding
							)
							VALUES (
								${fileId},
								${section.title},
								${section.content},
								${i},
								${sql.unsafe(`'[${sectionEmbedding}]'`)}
							)
						`;
					}
				});

				return { success: true };
			} catch (error) {
				console.error("Error adding markdown:", error);
				throw new Error(
					`Error adding markdown: ${error instanceof Error ? error.message : "Unknown error"}`,
				);
			}
		},
	);
