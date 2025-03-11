import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { sql } from "bun";
import { z } from "zod";
import { splitMarkdownBySecondHeading } from "./markdown";
import { convertUrlToMarkdown } from "./openai/convertUrlToMarkdown";
import { generateEmbedding } from "./pdf";
import { type UploadedFile, uploadFileToS3 } from "./s3";
import { getSession } from "./utils";

function getResourceType(fileType: string) {
	if (fileType.startsWith("image/")) return "image";
	if (fileType === "application/pdf") return "pdf";
	if (
		fileType.includes("word") ||
		fileType ===
			"application/vnd.openxmlformats-officedocument.wordprocessingml.document"
	)
		return "doc";
	if (
		fileType.includes("presentation") ||
		fileType ===
			"application/vnd.openxmlformats-officedocument.presentationml.presentation"
	)
		return "presentation";
	if (
		fileType.includes("spreadsheet") ||
		fileType ===
			"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
	)
		return "spreadsheet";
	if (fileType.includes("audio")) return "audio";
	if (fileType.includes("video")) return "video";
	return "other";
}

const uploadFileArgs = z
	.object({
		file: z.instanceof(File).optional(),
		externalUrl: z.string().optional(),
		titleId: z.number().optional(),
		chapterId: z.number().optional(),
	})
	.refine(
		(data) => data.titleId || data.chapterId,
		"Must provide either titleId or chapterId",
	);
export interface UploadFileResult {
	success: boolean;
	fileId: number;
	resourceId: number;
}
export const uploadFile = createServerFn({
	method: "POST",
})
	.validator(uploadFileArgs)
	.handler(
		async ({
			data: { file, externalUrl, titleId, chapterId },
		}): Promise<UploadFileResult> => {
			const session = await getSession(getCookie("aitSession"));
			if (!session) throw new Error("Unauthorized: No session found");
			try {
				let uploadedFile: UploadedFile;
				if (file) uploadedFile = await uploadFileToS3(file);

				const { resourceId, fileId } = await sql.begin(async (tx) => {
					if (chapterId && titleId) {
						const chapterCheck =
							await tx`SELECT id FROM chapters WHERE id = ${chapterId} AND title_id = ${titleId}`;
						if (chapterCheck.length === 0)
							throw new Error("Invalid chapter and title combination");
					}

					const resourceResult = await tx`
					INSERT INTO resources(user_id, external_url, title_id, chapter_id)
					VALUES (
						${session.userId},
						${externalUrl || null},
						${titleId},
						${chapterId}
					)
					RETURNING id
				`;
					const resourceId = resourceResult[0].id;

					let fileId: number | null = null;
					if (uploadedFile) {
						const fileResult = await tx`
					INSERT INTO files(resource_id, filename, original_name, content_type, size, url) 
					VALUES (
						${resourceId},
						${uploadedFile.fileName}, 
						${uploadedFile.originalName}, 
						${uploadedFile.contentType}, 
						${uploadedFile.size}, 
						${uploadedFile.url}
					)
					RETURNING id
				`;
						fileId = fileResult[0].id;
					}
					return { resourceId, fileId };
				});

				return {
					success: true,
					fileId: fileId,
					resourceId: resourceId,
				};
			} catch (error) {
				throw new Error(
					`Error uploading file: ${error instanceof Error ? error.message : "Unknown error"}`,
				);
			}
		},
	);

interface GetUserResourcesResult {
	resource_id: number;
	external_url: string | null;
	markdown_content: string | null;
	resource_created_at: string;
	title_id: number | null;
	title_name: string | null;
	title_author: string | null;
	chapter_id: number | null;
	chapter_name: string | null;
	chapter_num: number | null;
	file_id: number;
	original_name: string;
	content_type: string;
	size: number;
	url: string;
	created_at: string;
}

export const getUserFiles = createServerFn({ method: "GET" }).handler(
	async () => {
		const session = await getSession(getCookie("aitSession"));
		if (!session) return { resources: [] };

		const resources: GetUserResourcesResult[] = await sql`
      SELECT 
        r.id as resource_id, 
        r.external_url,
        r.markdown_content,
        r.created_at,
        r.title_id,
        t.name as title_name,
        t.author as title_author,
        r.chapter_id,
        c.name as chapter_name,
        c.num as chapter_num,
        f.id as file_id, 
        f.original_name, 
        f.content_type, 
        f.size, 
        f.url
      FROM resources r
      LEFT JOIN files f ON r.id = f.resource_id
      LEFT JOIN titles t ON r.title_id = t.id
      LEFT JOIN chapters c ON r.chapter_id = c.id
      WHERE r.user_id = ${session.userId}
      ORDER BY r.created_at DESC
    `;

		return {
			resources: resources.map((r) => ({
				resourceId: r.resource_id,
				externalUrl: r.external_url,
				markdownContent: r.markdown_content,
				titleId: r.title_id,
				titleName: r.title_name,
				titleAuthor: r.title_author,
				chapterId: r.chapter_id,
				chapterName: r.chapter_name,
				chapterNum: r.chapter_num,
				fileId: r.file_id,
				originalName: r.original_name,
				contentType: r.content_type,
				size: r.size,
				url: r.url,
				createdAt: r.created_at,
				hasMarkdown: r.markdown_content !== null,
			})),
		};
	},
);

interface SectionResult {
	section_id: number;
	resource_id: number;
	section_title: string;
	section_content: string;
	original_name: string;
	url: string;
	similarity: number;
}

interface ResourceResult {
	resource_id: number;
	external_url: string | null;
	markdown_content: string | null;
	file_id: number | null;
	original_name: string | null;
	url: string | null;
	similarity: number;
}

export interface SearchPDFResult {
	sections: {
		sectionId: number;
		resourceId: number;
		title: string;
		content: string;
		originalName: string | null;
		url: string | null;
		similarity: number;
	}[];
	resources: {
		resourceId: number;
		externalUrl: string | null;
		markdownContent: string | null;
		fileId: number | null;
		originalName: string | null;
		url: string | null;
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
						r.id as resource_id,
						s.title as section_title,
						s.content as section_content,
						f.original_name,
						f.url,
						1 - (s.section_embedding <=> ${sql.unsafe(`'[${queryEmbedding}]'`)}) as similarity
					FROM resource_sections s
					JOIN resources r ON s.resource_id = r.id
					LEFT JOIN files f ON f.resource_id = r.id
					WHERE s.section_embedding IS NOT NULL
					AND r.user_id = ${session.userId}
					ORDER BY similarity DESC
					LIMIT 7
				`;
				const sections = sectionResults.map((s) => ({
					sectionId: s.section_id,
					resourceId: s.resource_id,
					title: s.section_title,
					content: s.section_content,
					originalName: s.original_name,
					url: s.url,
					similarity: s.similarity,
				}));

				const resourceResults: ResourceResult[] = await sql`
					SELECT 
						r.id as resource_id,
						r.external_url,
						r.markdown_content,
						f.id as file_id, 
						f.original_name, 
						f.url, 
						1 - (r.content_embedding <=> ${sql.unsafe(`'[${queryEmbedding}]'`)}) as similarity
					FROM resources r
					LEFT JOIN files f ON f.resource_id = r.id
					WHERE 
						r.content_embedding IS NOT NULL
						AND r.markdown_content IS NOT NULL
						AND r.user_id = ${session.userId}
					ORDER BY similarity DESC
					LIMIT 3
				`;
				const resources = resourceResults.map((r) => ({
					resourceId: r.resource_id,
					externalUrl: r.external_url,
					markdownContent: r.markdown_content,
					fileId: r.file_id,
					originalName: r.original_name,
					url: r.url,
					similarity: r.similarity,
				}));

				return { results: { sections, resources } };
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

		const { resourceId, markdown } = data as {
			resourceId: number;
			markdown: string;
		};

		if (typeof resourceId !== "number" || !resourceId) {
			throw new Error("Resource ID is required");
		}

		if (typeof markdown !== "string" || !markdown.trim()) {
			throw new Error("Markdown content is required");
		}

		return { resourceId, markdown };
	})
	.handler(
		async ({
			data: { resourceId, markdown },
		}): Promise<{ success: boolean }> => {
			const session = await getSession(getCookie("aitSession"));
			if (!session) {
				throw new Error("Unauthorized: No session found");
			}

			try {
				const resourceCheck = await sql`
					SELECT r.id, r.user_id 
					FROM resources r
					WHERE r.id = ${resourceId}
				`;

				if (resourceCheck.length === 0) {
					throw new Error("Resource not found");
				}

				if (resourceCheck[0].user_id !== session.userId) {
					throw new Error(
						"Unauthorized: You don't have permission to modify this resource",
					);
				}

				await sql.begin(async (tx) => {
					await tx`
						UPDATE resources
						SET markdown_content = ${markdown}
						WHERE id = ${resourceId}
					`;

					const sections = splitMarkdownBySecondHeading(markdown);

					const fullEmbedding = await generateEmbedding(markdown);

					await tx`
						UPDATE resources
						SET content_embedding = ${sql.unsafe(`'[${fullEmbedding}]'`)}
						WHERE id = ${resourceId}
					`;

					await tx`
						DELETE FROM resource_sections
						WHERE resource_id = ${resourceId}
					`;

					for (let i = 0; i < sections.length; i++) {
						const section = sections[i];

						const sectionEmbedding = await generateEmbedding(
							`${section.title}\n${section.content}`,
						);

						await tx`
							INSERT INTO resource_sections (
								resource_id,
								title,
								content,
								section_order,
								section_embedding
							)
							VALUES (
								${resourceId},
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

export const convertExternalUrlToMarkdown = createServerFn({ method: "POST" })
	.validator(
		z.object({
			resourceId: z.number(),
		}),
	)
	.handler(
		async ({
			data: { resourceId },
		}): Promise<{ success: boolean; markdownContent: string }> => {
			const session = await getSession(getCookie("aitSession"));
			if (!session) {
				throw new Error("Unauthorized: No session found");
			}

			try {
				const resourceCheck = await sql`
					SELECT r.id, r.user_id, r.external_url, r.markdown_content
					FROM resources r
					WHERE r.id = ${resourceId}
				`;

				if (resourceCheck.length === 0) {
					throw new Error("Resource not found");
				}

				if (resourceCheck[0].user_id !== session.userId) {
					throw new Error(
						"Unauthorized: You don't have permission to modify this resource",
					);
				}

				const externalUrl = resourceCheck[0].external_url;
				if (!externalUrl) {
					throw new Error("Resource does not have an external URL");
				}

				const markdownResult = await convertUrlToMarkdown(externalUrl);
				const markdownContent = `# ${markdownResult.title}\n\n${markdownResult.content}`;
				await sql.begin(async (tx) => {
					await tx`UPDATE resources SET markdown_content = ${markdownContent} WHERE id = ${resourceId}`;
					const fullEmbedding = await generateEmbedding(markdownContent);
					await tx`UPDATE resources SET content_embedding = ${sql.unsafe(`'[${fullEmbedding}]'`)} WHERE id = ${resourceId}`;

					const sections = splitMarkdownBySecondHeading(markdownContent);
					await tx`DELETE FROM resource_sections WHERE resource_id = ${resourceId}`;
					for (let i = 0; i < sections.length; i++) {
						const section = sections[i];
						const sectionEmbedding = await generateEmbedding(
							`${section.title}\n${section.content}`,
						);
						await tx`
							INSERT INTO resource_sections(resource_id, title, content, section_order, section_embedding)
							VALUES (
								${resourceId},
								${section.title},
								${section.content},
								${i},
								${sql.unsafe(`'[${sectionEmbedding}]'`)}
							)
						`;
					}
				});
				return { success: true, markdownContent };
			} catch (error) {
				console.error("Error converting URL to markdown:", error);
				throw new Error(
					`Error converting URL to markdown: ${error instanceof Error ? error.message : "Unknown error"}`,
				);
			}
		},
	);
