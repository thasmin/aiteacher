import { vi } from "vitest";
import { openai } from "../../src/lib/openai/common";

interface MockOpenAIResponse {
	choices: Array<{
		message?: {
			content: string;
		};
		delta?: {
			content?: string;
		};
	}>;
}

interface MockOpenAIStreamResponse {
	chunks: Array<{
		choices: Array<{
			delta: {
				content?: string;
			};
		}>;
	}>;
}

const globalOpenAIMock = vi.mocked(openai.chat.completions.create);

export function mockOpenAISuccess(response: MockOpenAIResponse) {
	// @ts-ignore
	globalOpenAIMock.mockImplementation(() => {
		return Promise.resolve(response as any);
	});
}

export function mockOpenAIStreamSuccess(response: MockOpenAIStreamResponse) {
	globalOpenAIMock.mockImplementation(() => {
		const asyncGenerator = async function* () {
			for (const chunk of response.chunks) {
				yield chunk;
			}
		};
		return asyncGenerator() as any;
	});
}

export function mockOpenAIError(error: Error) {
	// @ts-ignore
	globalOpenAIMock.mockImplementation(() => {
		return Promise.reject(error);
	});
}
