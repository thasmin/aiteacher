import { IncompleteJsonParser } from "incomplete-json-parser";
import type { ParsedResponse } from "openai/resources/responses/responses.mjs";
import * as z from "zod/v4";
import { notifyBugsnag } from "../../../postgres/utils";
import { openai, zodTextFormat } from "./common";

type DeepPartial<T> = T extends object
	? {
			[P in keyof T]?: DeepPartial<T[P]>;
		}
	: T;

// Mock OpenAI if E2E_TEST is true OR if running on E2E test port
const MOCK_OPENAI = process.env.E2E_TEST === "true" || process.env.PORT === "7342";

// Debug logging - use console.log directly to bypass test mode suppression
// biome-ignore lint/suspicious/noConsole: needed for E2E test debugging
console.log(
	`[LLM Init] MOCK_OPENAI=${MOCK_OPENAI}, E2E_TEST=${process.env.E2E_TEST}, PORT=${process.env.PORT}, NODE_ENV=${process.env.NODE_ENV}`,
);

// Generate mock responses for testing
function generateMockResponse<T extends z.ZodType>(schema: T): z.infer<T> {
	if (schema instanceof z.ZodString) {
		return "This is a mock string response." as z.infer<T>;
	}
	if (schema instanceof z.ZodObject) {
		const shape = schema.shape as Record<string, z.ZodType>;
		const result: Record<string, unknown> = {};
		for (const [key, value] of Object.entries(shape)) {
			if (value instanceof z.ZodString) {
				result[key] = "Mock response";
			} else if (value instanceof z.ZodNumber) {
				result[key] = 0;
			} else if (value instanceof z.ZodBoolean) {
				result[key] = false;
			} else if (value instanceof z.ZodArray) {
				result[key] = [];
			} else {
				result[key] = null;
			}
		}
		return result as z.infer<T>;
	}
	return {} as z.infer<T>;
}

// Base types for LLM operations
interface LLMConfig {
	model: string;
	temperature?: number;
	maxTokens?: number;
	reasoning?: { effort: "minimal" | "low" | "medium" | "high" };
}

function renderPrompt<TParams extends z.ZodRawShape>(
	template: string,
	validatedInput: z.infer<z.ZodObject<TParams>>,
) {
	let promptText = template;
	for (const [key, value] of Object.entries(validatedInput)) {
		const placeholder = `{{${key}}}`;
		promptText = promptText.replaceAll(
			new RegExp(placeholder, "g"),
			String(value ?? ""),
		);
	}
	return promptText;
}

export function llmParse<
	TParams extends z.ZodRawShape,
	TResponse extends z.ZodType,
>(opts: {
	name: string;
	config: LLMConfig;
	template: string;
	parameters: z.ZodObject<TParams>;
	responseSchema: TResponse;
}): (
	input: z.input<typeof opts.parameters>,
) => Promise<z.infer<typeof opts.responseSchema>> {
	return async (input) => {
		const { name, config, template, parameters, responseSchema } = opts;
		const validatedInput = parameters.parse(input);

		// biome-ignore lint/suspicious/noConsole: needed for E2E test debugging
		console.log(
			`[llmParse] ${name}: MOCK_OPENAI=${MOCK_OPENAI}, E2E_TEST=${process.env.E2E_TEST}`,
		);

		if (MOCK_OPENAI) {
			return generateMockResponse(responseSchema);
		}

		const promptText = renderPrompt<TParams>(template, validatedInput);
		const text =
			responseSchema instanceof z.ZodObject
				? { format: zodTextFormat(responseSchema, name) }
				: undefined;
		const result = await openai.responses.parse({
			model: config.model,
			input: promptText,
			text,
			reasoning: config.reasoning,
		});
		const parsed = result.output_parsed;
		if (!parsed) {
			notifyBugsnag(`${name}: No response from OpenAI`);
			throw new Error(`${name}: No response from OpenAI`);
		}
		return responseSchema.parse(parsed);
	};
}

export function llmStream<
	TParams extends z.ZodRawShape,
	TResponse extends z.ZodType,
>(opts: {
	name: string;
	config: LLMConfig;
	template: string;
	parameters: z.ZodObject<TParams>;
	responseSchema: TResponse;
}): (
	input: z.input<typeof opts.parameters>,
	handlers: {
		onDelta?: (delta: DeepPartial<z.infer<typeof opts.responseSchema>>) => void;
		onComplete?: (fullText: z.infer<typeof opts.responseSchema>) => void;
		onError?: (error: Error) => void;
	},
) => Promise<ParsedResponse<z.infer<typeof opts.responseSchema>>> {
	const { name, config, template, parameters, responseSchema } = opts;
	return async (input, handlers) => {
		try {
			const validatedInput = parameters.parse(input);

			// biome-ignore lint/suspicious/noConsole: needed for E2E test debugging
			console.log(
				`[llmStream] ${name}: MOCK_OPENAI=${MOCK_OPENAI}, E2E_TEST=${process.env.E2E_TEST}`,
			);

			if (MOCK_OPENAI) {
				// Simulate streaming with small delay
				const mockResponse = generateMockResponse(responseSchema);
				await new Promise((resolve) => setTimeout(resolve, 100));
				handlers.onDelta?.(
					mockResponse as DeepPartial<z.infer<typeof responseSchema>>,
				);
				await new Promise((resolve) => setTimeout(resolve, 100));
				handlers.onComplete?.(mockResponse);
				return {
					output_parsed: mockResponse,
				} as ParsedResponse<z.infer<typeof responseSchema>>;
			}

			const promptText = renderPrompt<TParams>(template, validatedInput);
			const text =
				responseSchema instanceof z.ZodObject
					? { format: zodTextFormat(responseSchema, name) }
					: undefined;
			const parser = new IncompleteJsonParser();
			return openai.responses
				.stream({
					model: config.model,
					stream: true,
					text,
					reasoning: config.reasoning,
					input: promptText,
				})
				.on("response.output_text.delta", (event) => {
					if (responseSchema instanceof z.ZodString) {
						return handlers.onDelta?.(
							event.delta as DeepPartial<z.infer<typeof responseSchema>>,
						);
					}
					parser.write(event.delta);
					handlers.onDelta?.(
						parser.getObjects() as DeepPartial<z.infer<typeof responseSchema>>,
					);
				})
				.on("response.output_text.done", (event) => {
					if (responseSchema instanceof z.ZodString) {
						return handlers.onComplete?.(
							event.text as z.infer<typeof responseSchema>,
						);
					}
					handlers.onComplete?.(parser.getObjects());
				})
				.on("response.refusal.done", (event) => {
					handlers.onError?.(new Error(`Refusal: ${event.refusal}`));
				})
				.finalResponse();
		} catch (error) {
			notifyBugsnag(`${name} streaming error:`, error);
			handlers.onError?.(error);
			throw error;
		}
	};
}

// Default configuration
export const DEFAULT_LLM_CONFIG: LLMConfig = {
	model: "gpt-5-mini",
	reasoning: { effort: "minimal" },
};
