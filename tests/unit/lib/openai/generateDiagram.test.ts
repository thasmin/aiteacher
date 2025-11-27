import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockOpenAI = {
	responses: {
		create: vi.fn(),
	},
};

// Mock the common module
vi.mock("../../../../src/lib/openai/common", () => ({
	openai: mockOpenAI,
}));

describe("generateDiagram", () => {
	let generateDiagram: any;

	beforeEach(async () => {
		vi.clearAllMocks();
		generateDiagram = await import(
			"../../../../src/lib/openai/generateDiagram"
		).then((mod) => mod.generateDiagram);
	});

	it("should generate diagram and return base64 image data", async () => {
		const mockImageData = "base64encodedimagedata";
		mockOpenAI.responses.create.mockResolvedValue({
			output: [
				{
					type: "image_generation_call",
					result: mockImageData,
				},
			],
		});

		const result = await generateDiagram("A flowchart showing process steps");

		expect(mockOpenAI.responses.create).toHaveBeenCalledWith({
			model: "gpt-5",
			input: "A flowchart showing process steps",
			tools: [{ type: "image_generation" }],
		});
		expect(result).toBe(mockImageData);
	});

	it("should filter output to find image_generation_call", async () => {
		const mockImageData = "base64encodedimagedata";
		mockOpenAI.responses.create.mockResolvedValue({
			output: [
				{
					type: "text",
					content: "Some text",
				},
				{
					type: "image_generation_call",
					result: mockImageData,
				},
				{
					type: "other",
					data: "other data",
				},
			],
		});

		const result = await generateDiagram("Diagram description");

		expect(result).toBe(mockImageData);
	});

	it("should throw error when no output returned", async () => {
		mockOpenAI.responses.create.mockResolvedValue({
			output: [],
		});

		await expect(generateDiagram("Some description")).rejects.toThrow(
			"No image data returned from OpenAI Image Generation",
		);
	});

	it("should throw error when output is undefined", async () => {
		mockOpenAI.responses.create.mockResolvedValue({
			output: undefined,
		});

		await expect(generateDiagram("Some description")).rejects.toThrow(
			"No image data returned from OpenAI Image Generation",
		);
	});

	it("should throw error when no image_generation_call found", async () => {
		mockOpenAI.responses.create.mockResolvedValue({
			output: [
				{
					type: "text",
					content: "Some text",
				},
			],
		});

		await expect(generateDiagram("Some description")).rejects.toThrow(
			"No image data returned from OpenAI Image Generation",
		);
	});

	it("should throw error when image result is undefined", async () => {
		mockOpenAI.responses.create.mockResolvedValue({
			output: [
				{
					type: "image_generation_call",
					result: undefined,
				},
			],
		});

		await expect(generateDiagram("Some description")).rejects.toThrow(
			"No image data returned from OpenAI Image Generation",
		);
	});

	describe("mock mode", () => {
		const originalEnv = process.env.MOCK_OPENAI;

		afterEach(() => {
			process.env.MOCK_OPENAI = originalEnv;
		});

		it("should return mock image data when MOCK_OPENAI is true", async () => {
			process.env.MOCK_OPENAI = "true";

			// Need to re-import to get the updated environment variable
			vi.resetModules();
			const { generateDiagram: mockGenerateDiagram } = await import(
				"../../../../src/lib/openai/generateDiagram"
			);

			const result = await mockGenerateDiagram("Any description");

			expect(result).toBe(
				"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
			);
			expect(mockOpenAI.responses.create).not.toHaveBeenCalled();
		});
	});

	it("should handle complex diagram descriptions", async () => {
		const complexDescription =
			"A detailed flowchart diagram showing the authentication process with multiple decision points, including OAuth flow, JWT token validation, and session management with labeled boxes and arrows";
		const mockImageData = "complexdiagrambase64data";

		mockOpenAI.responses.create.mockResolvedValue({
			output: [
				{
					type: "image_generation_call",
					result: mockImageData,
				},
			],
		});

		const result = await generateDiagram(complexDescription);

		expect(mockOpenAI.responses.create).toHaveBeenCalledWith({
			model: "gpt-5",
			input: complexDescription,
			tools: [{ type: "image_generation" }],
		});
		expect(result).toBe(mockImageData);
	});
});
