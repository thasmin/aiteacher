import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Mock Bun's S3Client
const mockWrite = vi.fn().mockResolvedValue(undefined);
const mockFile = vi.fn().mockReturnValue({ write: mockWrite });

// S3Client mock class
class MockS3Client {
	constructor(public config: any) {}
	file(path: string) {
		return mockFile(path);
	}
}

vi.mock("bun", () => ({
	S3Client: MockS3Client,
}));

// Mock crypto
vi.mock("node:crypto", () => ({
	randomUUID: vi.fn().mockReturnValue("12345678-1234-1234-1234-123456789abc"),
}));

describe("uploadImage", () => {
	let uploadImage: any;

	const originalEnv = {
		AWS_S3_ENDPOINT: process.env.AWS_S3_ENDPOINT,
		AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID,
		AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY,
		AWS_S3_BUCKET: process.env.AWS_S3_BUCKET,
		AWS_S3_PUBLIC_URL: process.env.AWS_S3_PUBLIC_URL,
		AWS_REGION: process.env.AWS_REGION,
	};

	beforeEach(async () => {
		vi.clearAllMocks();

		// Set up environment variables
		process.env.AWS_S3_ENDPOINT =
			"https://test-endpoint.r2.cloudflarestorage.com";
		process.env.AWS_ACCESS_KEY_ID = "test-access-key";
		process.env.AWS_SECRET_ACCESS_KEY = "test-secret-key";
		process.env.AWS_S3_BUCKET = "test-bucket";
		process.env.AWS_S3_PUBLIC_URL = "https://public.example.com";
		process.env.AWS_REGION = "auto";

		// Reset modules to ensure fresh import with new env vars
		vi.resetModules();

		uploadImage = await import("../../../../src/lib/storage/s3").then(
			(mod) => mod.uploadImage,
		);
	});

	afterEach(() => {
		// Restore original environment
		Object.assign(process.env, originalEnv);
	});

	it("should upload base64 image data to S3", async () => {
		const base64Data =
			"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

		const url = await uploadImage(base64Data);

		expect(mockFile).toHaveBeenCalledWith(
			"test-bucket/lesson-diagrams/12345678-1234-1234-1234-123456789abc.png",
		);
		expect(mockWrite).toHaveBeenCalledWith(Buffer.from(base64Data, "base64"), {
			type: "image/png",
		});
		expect(url).toBe(
			"https://public.example.com/lesson-diagrams/12345678-1234-1234-1234-123456789abc.png",
		);
	});

	it("should use custom content type when provided", async () => {
		const base64Data = "base64imagedata";

		await uploadImage(base64Data, "image/jpeg");

		expect(mockWrite).toHaveBeenCalledWith(Buffer.from(base64Data, "base64"), {
			type: "image/jpeg",
		});
	});

	it("should generate unique keys for each upload", async () => {
		const { randomUUID } = await import("node:crypto");
		const mockRandomUUID = vi.mocked(randomUUID);

		// First upload
		mockRandomUUID.mockReturnValueOnce(
			"12345678-1234-1234-1234-123456789001" as ReturnType<typeof randomUUID>,
		);
		await uploadImage("data1");
		expect(mockFile).toHaveBeenCalledWith(
			"test-bucket/lesson-diagrams/12345678-1234-1234-1234-123456789001.png",
		);

		// Second upload
		mockRandomUUID.mockReturnValueOnce(
			"12345678-1234-1234-1234-123456789002" as ReturnType<typeof randomUUID>,
		);
		await uploadImage("data2");
		expect(mockFile).toHaveBeenCalledWith(
			"test-bucket/lesson-diagrams/12345678-1234-1234-1234-123456789002.png",
		);
	});

	it("should handle empty base64 string", async () => {
		const url = await uploadImage("");

		expect(mockWrite).toHaveBeenCalledWith(Buffer.from("", "base64"), {
			type: "image/png",
		});
		expect(url).toBe(
			"https://public.example.com/lesson-diagrams/12345678-1234-1234-1234-123456789abc.png",
		);
	});

	it("should throw error when AWS_S3_ENDPOINT is missing", async () => {
		delete process.env.AWS_S3_ENDPOINT;
		vi.resetModules();

		const { uploadImage: uploadImageNoEndpoint } = await import(
			"../../../../src/lib/storage/s3"
		);

		await expect(uploadImageNoEndpoint("data", "image/png")).rejects.toThrow(
			"AWS_S3_ENDPOINT is not defined",
		);
	});

	it("should throw error when AWS_ACCESS_KEY_ID is missing", async () => {
		delete process.env.AWS_ACCESS_KEY_ID;
		vi.resetModules();

		const { uploadImage: uploadImageNoKey } = await import(
			"../../../../src/lib/storage/s3"
		);

		await expect(uploadImageNoKey("data", "image/png")).rejects.toThrow(
			"AWS_ACCESS_KEY_ID is not defined",
		);
	});

	it("should throw error when AWS_SECRET_ACCESS_KEY is missing", async () => {
		delete process.env.AWS_SECRET_ACCESS_KEY;
		vi.resetModules();

		const { uploadImage: uploadImageNoSecret } = await import(
			"../../../../src/lib/storage/s3"
		);

		await expect(uploadImageNoSecret("data", "image/png")).rejects.toThrow(
			"AWS_SECRET_ACCESS_KEY is not defined",
		);
	});

	it("should throw error when AWS_S3_BUCKET is missing", async () => {
		delete process.env.AWS_S3_BUCKET;
		vi.resetModules();

		const { uploadImage: uploadImageNoBucket } = await import(
			"../../../../src/lib/storage/s3"
		);

		await expect(uploadImageNoBucket("data", "image/png")).rejects.toThrow(
			"AWS_S3_BUCKET is not defined",
		);
	});

	it("should reuse S3 client instance for multiple uploads", async () => {
		await uploadImage("data1");
		await uploadImage("data2");
		await uploadImage("data3");

		// Write should be called three times
		expect(mockWrite).toHaveBeenCalledTimes(3);
	});

	it("should construct correct public URL with bucket and key", async () => {
		process.env.AWS_S3_PUBLIC_URL = "https://cdn.example.com";
		vi.resetModules();

		const { uploadImage: uploadImageCustomURL } = await import(
			"../../../../src/lib/storage/s3"
		);

		const url = await uploadImageCustomURL("data", "image/png");

		expect(url).toBe(
			"https://cdn.example.com/lesson-diagrams/12345678-1234-1234-1234-123456789abc.png",
		);
	});
});
