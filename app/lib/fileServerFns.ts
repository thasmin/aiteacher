import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { type TransactionSQL, sql } from "bun";
import { z } from "zod";
import { splitMarkdownBySecondHeading } from "./markdown";
import { generateEmbedding } from "./openai/common";
import {
	convertUrlToMarkdown,
	reformatMarkdown,
} from "./openai/convertUrlToMarkdown";
import { type UploadedFile, uploadFileToS3 } from "./s3";
import { getSession, getUser } from "./utils";

async function createSectionsFromMarkdown(
	tx: TransactionSQL,
	resourceId: number,
	markdown: string,
): Promise<void> {
	const fullEmbedding = await generateEmbedding(markdown);
	await tx`UPDATE resources SET content_embedding = ${sql.unsafe(`'[${fullEmbedding}]'`)} WHERE id = ${resourceId}`;
	await tx`DELETE FROM resource_sections WHERE resource_id = ${resourceId}`;
	const sections = splitMarkdownBySecondHeading(markdown);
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
}

const uploadFileArgs = z
	.object({
		file: z.instanceof(File).optional(),
		externalUrl: z.string().optional(),
		titleId: z.number().optional(),
		chapterId: z.number().optional(),
		markdown: z.string().optional(),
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
			data: { file, externalUrl, titleId, chapterId, markdown },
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
					INSERT INTO resources(external_url, title_id, chapter_id, markdown_content)
					VALUES (
						${externalUrl || null},
						${titleId},
						${chapterId},
						${markdown || null}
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

					if (markdown) {
						try {
							await createSectionsFromMarkdown(tx, resourceId, markdown);
						} catch (error) {
							console.error("Error creating embeddings for markdown:", error);
						}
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

interface GetResourcesResult {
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
	num_sections: number;
}

export const getResource = createServerFn({ method: "GET" })
	.validator((data: { resourceId: number }) => data)
	.handler(async ({ data: { resourceId } }) => {
		const user = await getUser(getCookie("aitSession"));
		if (user?.role !== "admin")
			throw new Error("Unauthorized: only admins can get resources");
		const resources: GetResourcesResult[] = await sql`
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
        f.url,
				(SELECT COUNT(rs.id) FROM resource_sections rs WHERE rs.resource_id = r.id) as num_sections
      FROM resources r
      LEFT JOIN files f ON r.id = f.resource_id
      LEFT JOIN titles t ON r.title_id = t.id
      LEFT JOIN chapters c ON r.chapter_id = c.id
      WHERE r.id = ${resourceId}
    `;
		const r = resources[0];
		if (!r) {
			console.error("getResource: Resource not found");
			return null;
		}
		return {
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
			numSections: r.num_sections,
		};
	});

export const getResources = createServerFn({ method: "GET" }).handler(
	async () => {
		const user = await getUser(getCookie("aitSession"));
		if (user?.role !== "admin")
			throw new Error("Unauthorized: only admins can get resources");
		const resources: GetResourcesResult[] = await sql`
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
        f.url,
				(SELECT COUNT(rs.id) FROM resource_sections rs WHERE rs.resource_id = r.id) as num_sections
      FROM resources r
      LEFT JOIN files f ON r.id = f.resource_id
      LEFT JOIN titles t ON r.title_id = t.id
      LEFT JOIN chapters c ON r.chapter_id = c.id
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
				numSections: r.num_sections,
			})),
		};
	},
);

interface ResourceSectionResult {
	section_id: number;
	resource_id: number;
	title: string;
	content: string;
	section_order: number;
}
export const getResourceSections = createServerFn({ method: "GET" })
	.validator(z.object({ resourceId: z.number() }))
	.handler(async ({ data: { resourceId } }) => {
		const user = await getUser(getCookie("aitSession"));
		if (user?.role !== "admin")
			throw new Error("Unauthorized: only admins can get resources");
		const sectionResults: ResourceSectionResult[] = await sql`
			SELECT s.id as section_id, r.id as resource_id, s.section_order, s.title, s.content
			FROM resource_sections s JOIN resources r ON s.resource_id = r.id
			WHERE r.id = ${resourceId}
			ORDER BY s.section_order
		`;
		return sectionResults.map((s) => ({
			sectionId: s.section_id,
			resourceId: s.resource_id,
			title: s.title,
			content: s.content,
			num: s.section_order,
		}));
	});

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
			const user = await getUser(getCookie("aitSession"));
			if (user?.role !== "admin")
				throw new Error("Unauthorized: only admins can search PDFs");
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
					WHERE r.content_embedding IS NOT NULL AND r.markdown_content IS NOT NULL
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
	.validator(z.object({ resourceId: z.number(), markdown: z.string() }))
	.handler(
		async ({
			data: { resourceId, markdown },
		}): Promise<{ success: boolean }> => {
			const user = await getUser(getCookie("aitSession"));
			if (user?.role !== "admin")
				throw new Error("Unauthorized: only admins can add markdown");
			try {
				const resourceCheck =
					await sql`SELECT r.id FROM resources r WHERE r.id = ${resourceId}`;
				if (resourceCheck.length === 0)
					throw new Error("addMarkdownToPdf: Resource not found");

				await sql.begin(async (tx) => {
					await tx`UPDATE resources SET markdown_content = ${markdown} WHERE id = ${resourceId}`;
					try {
						await createSectionsFromMarkdown(tx, resourceId, markdown);
					} catch (error) {
						console.error("Error creating embeddings:", error);
						await tx`UPDATE resources SET content_embedding = NULL WHERE id = ${resourceId}`;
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
	.validator(z.object({ resourceId: z.number() }))
	.handler(
		async ({
			data: { resourceId },
		}): Promise<{ success: boolean; markdownContent: string }> => {
			const user = await getUser(getCookie("aitSession"));
			if (user?.role !== "admin")
				throw new Error("Unauthorized: only admins can convert URLs");
			try {
				const resourceCheck = await sql`
					SELECT r.id, r.external_url, r.markdown_content FROM resources r WHERE r.id = ${resourceId}
				`;
				if (resourceCheck.length === 0)
					throw new Error("convertUrlToMarkdown: Resource not found");
				const externalUrl = resourceCheck[0].external_url;
				if (!externalUrl)
					throw new Error("Resource does not have an external URL");

				const markdownResult = await convertUrlToMarkdown(externalUrl);
				if (!markdownResult)
					throw new Error(
						`Error converting URL to markdown for resource id ${resourceId}`,
					);
				const markdownContent = `# ${markdownResult.title}\n\n${markdownResult.content}`;

				await sql.begin(async (tx) => {
					await tx`UPDATE resources SET markdown_content = ${markdownContent} WHERE id = ${resourceId}`;
					try {
						await createSectionsFromMarkdown(tx, resourceId, markdownContent);
					} catch (error) {
						console.error("Error creating embeddings:", error);
						await tx`UPDATE resources SET content_embedding = NULL WHERE id = ${resourceId}`;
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

export const reformatMarkdownContent = createServerFn({ method: "POST" })
	.validator(z.object({ markdown: z.string() }))
	.handler(
		async ({
			data: { markdown },
		}): Promise<{ reformattedMarkdown: string }> => {
			const user = await getUser(getCookie("aitSession"));
			if (user?.role !== "admin")
				throw new Error("Unauthorized: only admins can reformat markdown");
			try {
				const reformattedMarkdown = await reformatMarkdown(markdown);
				return { reformattedMarkdown };
			} catch (error) {
				console.error("Error reformatting markdown:", error);
				throw new Error(
					`Error reformatting markdown: ${error instanceof Error ? error.message : "Unknown error"}`,
				);
			}
		},
	);

export const updateResourceMarkdown = createServerFn({ method: "POST" })
	.validator(
		z.object({
			resourceId: z.number(),
			markdown: z.string(),
		}),
	)
	.handler(async ({ data: { resourceId, markdown } }) => {
		const user = await getUser(getCookie("aitSession"));
		if (user?.role !== "admin")
			throw new Error("Unauthorized: only admins can update resources");
		await sql.begin(async (tx) => {
			await tx`UPDATE resources SET markdown_content = ${markdown} WHERE id = ${resourceId}`;
			await createSectionsFromMarkdown(tx, resourceId, markdown);
			return { success: true };
		});
	});
