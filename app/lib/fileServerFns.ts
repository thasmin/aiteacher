import { createServerFn } from "@tanstack/start";
import { getCookie } from "@tanstack/start/server";
import { getSession } from "./utils";
import { sql } from "bun";
import { uploadFileToS3, type UploadedFile } from "./s3";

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
		if (file.type !== 'application/pdf') throw new Error("Only PDF files are allowed");
		return { file };
	})
	.handler(async ({ data: { file } }): Promise<UploadFileResult> => {
		const session = await getSession(getCookie("aitSession"));
		if (!session) {
			throw new Error("Unauthorized: No session found");
		}

		try {
			const uploadedFile = await uploadFileToS3(file);
			const result = await sql`
        INSERT INTO files (
          user_id, 
          filename, 
          original_name, 
          content_type, 
          size, 
          url
        ) 
        VALUES (
          ${session.userId}, 
          ${uploadedFile.fileName}, 
          ${uploadedFile.originalName}, 
          ${uploadedFile.contentType}, 
          ${uploadedFile.size}, 
          ${uploadedFile.url}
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
