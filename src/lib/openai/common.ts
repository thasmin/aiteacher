import OpenAI from "openai";
import {
	type AutoParseableTextFormat,
	makeParseableTextFormat,
} from "openai/lib/parser.mjs";
import type { ResponseFormatTextJSONSchemaConfig } from "openai/resources/responses/responses.mjs";
import * as z from "zod/v4";

const env = z
	.object({ OPENAI_API_KEY: z.string().optional() })
	.parse(process.env);

export const openai = new OpenAI({
	apiKey: env.OPENAI_API_KEY ?? "mock-api-key",
});

export function zodTextFormat<ZodInput extends z.ZodType>(
	zodObject: ZodInput,
	name: string,
	props?: Omit<
		ResponseFormatTextJSONSchemaConfig,
		"schema" | "type" | "strict" | "name"
	>,
): AutoParseableTextFormat<z.infer<ZodInput>> {
	return makeParseableTextFormat(
		{
			type: "json_schema",
			...props,
			name,
			strict: true,
			schema: z.toJSONSchema(zodObject, { target: "draft-7" }),
		},
		(content) => zodObject.parse(JSON.parse(content)),
	);
}
