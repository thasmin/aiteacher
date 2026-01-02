import { createFileRoute } from "@tanstack/react-router";
import { openai } from "../../lib/openai/common";

async function handler({ request }: { request: Request }) {
	if (request.method !== "POST") {
		return new Response("Method not allowed", { status: 405 });
	}

	const body = await request.json();
	const prompt = body.prompt as string;

	if (!prompt) {
		return new Response("Missing prompt", { status: 400 });
	}

	const stream = await openai.responses.stream({
		model: "gpt-5-mini",
		stream: true,
		input: prompt,
	});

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
			"Content-Type": "text/plain; charset=utf-8",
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
