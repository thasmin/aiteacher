import { S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";

if (!process.env.AWS_S3_ENDPOINT) throw new Error("Missing AWS endpoint");
if (!process.env.AWS_S3_BUCKET) throw new Error("Missing AWS S3 bucket");
if (!process.env.AWS_ACCESS_KEY_ID || !process.env.AWS_SECRET_ACCESS_KEY)
	throw new Error("Missing AWS credentials");

export const s3Client = new S3Client({
	endpoint: process.env.AWS_S3_ENDPOINT,
	region: process.env.AWS_REGION,
	credentials: {
		accessKeyId: process.env.AWS_ACCESS_KEY_ID || "",
		secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || "",
	},
});

export interface UploadedFile {
	originalName: string;
	fileName: string;
	contentType: string;
	size: number;
	url: string;
}

export async function uploadFileToS3(
	file: File,
	directory = "uploads",
): Promise<UploadedFile> {
	const fileName = `${directory}/${Date.now()}-${file.name.replace(/\s+/g, "-")}`;
	const bucketName = process.env.AWS_S3_BUCKET || "";
	const upload = new Upload({
		client: s3Client,
		params: {
			Bucket: bucketName,
			Key: fileName,
			Body: Buffer.from(await file.arrayBuffer()),
			ContentType: file.type,
		},
	});
	await upload.done();
	return {
		originalName: file.name,
		fileName,
		contentType: file.type,
		size: file.size,
		url: `https://${bucketName}.s3.amazonaws.com/${fileName}`,
	};
}
