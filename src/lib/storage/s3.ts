import { S3Client } from "bun";
import { randomUUID } from "node:crypto";

let s3Client: S3Client;

const getS3Client = () => {
	if (s3Client) return s3Client;

	if (!process.env.AWS_S3_ENDPOINT) {
		throw new Error("AWS_S3_ENDPOINT is not defined");
	}
	if (!process.env.AWS_ACCESS_KEY_ID) {
		throw new Error("AWS_ACCESS_KEY_ID is not defined");
	}
	if (!process.env.AWS_SECRET_ACCESS_KEY) {
		throw new Error("AWS_SECRET_ACCESS_KEY is not defined");
	}
	// Configure S3 client for Cloudflare R2
	s3Client = new S3Client({
		region: process.env.AWS_REGION || "auto",
		endpoint: process.env.AWS_S3_ENDPOINT,
		accessKeyId: process.env.AWS_ACCESS_KEY_ID,
		secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
	});
	return s3Client;
};

const getS3BucketName = () => {
	const BUCKET_NAME = process.env.AWS_S3_BUCKET;
	if (!BUCKET_NAME) {
		throw new Error("AWS_S3_BUCKET is not defined");
	}
	return BUCKET_NAME;
};

/**
 * Upload an image buffer to Cloudflare R2 storage
 * @param imageData - The image data as a base64 string to upload
 * @param contentType - The MIME type of the image (e.g., 'image/png')
 * @returns The public URL of the uploaded image
 */
export async function uploadImage(
	imageData: string,
	contentType: string,
): Promise<string> {
	// Generate unique key for the image
	const key = `lesson-diagrams/${randomUUID()}.png`;

	// Upload to R2
	await getS3Client()
		.file(`${getS3BucketName()}/${key}`)
		.write(Buffer.from(imageData, "base64"), { type: contentType });

	// Construct public URL
	// Note: This assumes the R2 bucket is configured with public access
	// You may need to adjust the URL format based on your R2 setup
	const s3PublicUrl = process.env.AWS_S3_PUBLIC_URL;
	if (!s3PublicUrl) {
		throw new Error("AWS_S3_PUBLIC_URL is not defined");
	}
	const publicUrl = `${s3PublicUrl}/${key}`;

	return publicUrl;
}
