import { openai } from "./common";

/**
 * Generate a diagram image using OpenAI's Image Generation API
 * @param description - Detailed description of the diagram to generate
 * @returns Base64 encoded string containing the generated image (PNG format)
 */
export async function generateDiagram(description: string): Promise<string> {
	// Check if we're in mock mode
	if (process.env.MOCK_OPENAI === "true") {
		// Return a minimal valid PNG for testing
		return "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
	}

	// Generate image using OpenAI Image Generation
	const response = await openai.responses.create({
		model: "gpt-5",
		input: description,
		tools: [{ type: "image_generation" }],
	});

	if (!response.output || response.output.length === 0) {
		throw new Error("No image data returned from OpenAI Image Generation");
	}

	const imageData = response.output
		.filter((output) => output.type === "image_generation_call")
		.map((output) => output.result);
	if (!imageData[0]) {
		throw new Error("No image data returned from OpenAI Image Generation");
	}
	return imageData[0];
}
