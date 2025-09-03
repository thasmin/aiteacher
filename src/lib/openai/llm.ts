import type { ParsedResponse } from "openai/resources/responses/responses.mjs";
import { z } from "zod";
import { notifyBugsnag } from "../../../postgres/utils";
import { openai, zodTextFormat } from "./common";

// Base types for LLM operations
export interface LLMConfig {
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

export function llmStream<TParams extends z.ZodRawShape>(opts: {
	name: string;
	config: LLMConfig;
	template: string;
	parameters: z.ZodObject<TParams>;
}): (
	input: z.input<typeof opts.parameters>,
	handlers: {
		onDelta?: (delta: string) => void;
		onComplete?: (fullText: string) => void;
		onError?: (error: Error) => void;
	},
) => Promise<ParsedResponse<null>> {
	const { name, config, template, parameters } = opts;
	return async (input, handlers) => {
		try {
			const validatedInput = parameters.parse(input);
			const promptText = renderPrompt<TParams>(template, validatedInput);
			return openai.responses
				.stream({
					model: config.model,
					stream: true,
					input: promptText,
				})
				.on("response.output_text.delta", (event) => {
					handlers.onDelta?.(event.delta);
				})
				.on("response.output_text.done", (event) => {
					handlers.onComplete?.(event.text);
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

export type LLMOperation<
	TParams extends z.ZodRawShape,
	TResponse extends z.ZodRawShape,
> = {
	name: string;
	config: LLMConfig;
	template: string;
	parameters: z.ZodType<TParams>;
	responseSchema: z.ZodType<TResponse>;
};

// Default configuration
export const DEFAULT_LLM_CONFIG: LLMConfig = {
	model: "gpt-5-mini",
	reasoning: { effort: "minimal" },
};
