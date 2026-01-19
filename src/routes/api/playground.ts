import { createFileRoute } from "@tanstack/react-router";
import { openai } from "../../lib/openai/common";

interface JsonSchema {
	type: string;
	properties?: Record<string, unknown>;
	[key: string]: unknown;
}

async function handler({ request }: { request: Request }) {
	if (request.method !== "POST") {
		return new Response("Method not allowed", { status: 405 });
	}

	const body = (await request.json()) as {
		prompt?: string;
		schema?: JsonSchema;
	};
	const prompt = body.prompt;
	const schema = body.schema;

	if (!prompt) {
		return new Response("Missing prompt", { status: 400 });
	}

	const streamOptions: Parameters<typeof openai.responses.stream>[0] = {
		model: "gpt-5-mini",
		stream: true,
		input: prompt,
	};

	if (schema) {
		streamOptions.text = {
			format: {
				type: "json_schema",
				name: "playground_response",
				strict: true,
				schema,
			},
		};
	}

	const stream = await openai.responses.stream(streamOptions);

	const encoder = new TextEncoder();
	const readable = new ReadableStream({
		async start(controller) {
			stream.on("response.output_text.delta", (event) => {
				controller.enqueue(encoder.encode(event.delta));
			});

			stream.on("response.output_text.done", () => {
				controller.close();
			});

			stream.on("error", (error) => {
				controller.error(error);
			});

			await stream.finalResponse();
		},
	});

	return new Response(readable, {
		headers: {
			"Content-Type": schema ? "application/json" : "text/plain; charset=utf-8",
			"Transfer-Encoding": "chunked",
		},
	});
}

export const Route = createFileRoute("/api/playground")({
	server: {
		handlers: {
			POST: handler,
		},
	},
});
