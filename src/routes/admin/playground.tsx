import { createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import Layout from "../../components/Layout";

export const Route = createFileRoute("/admin/playground")({
	beforeLoad: (ctx) => {
		const user = ctx.context.session;
		if (!user)
			throw redirect({ to: "/login", search: { back: ctx.location.pathname } });
		if (user.role !== "admin") throw redirect({ to: "/" });
	},
	component: PlaygroundPage,
});

const DEFAULT_SCHEMA = `{
  "type": "object",
  "properties": {
    "result": {
      "type": "string"
    }
  },
  "required": ["result"],
  "additionalProperties": false
}`;

function PlaygroundPage() {
	const [prompt, setPrompt] = useState("");
	const [response, setResponse] = useState("");
	const [loading, setLoading] = useState(false);
	const [useSchema, setUseSchema] = useState(false);
	const [schemaText, setSchemaText] = useState(DEFAULT_SCHEMA);
	const [schemaError, setSchemaError] = useState<string | null>(null);

	function validateSchema(text: string): object | null {
		try {
			const parsed = JSON.parse(text);
			setSchemaError(null);
			return parsed;
		} catch (e) {
			setSchemaError(e instanceof Error ? e.message : "Invalid JSON");
			return null;
		}
	}

	function handleSchemaChange(text: string) {
		setSchemaText(text);
		if (useSchema) {
			validateSchema(text);
		}
	}

	async function handleSubmit() {
		if (!prompt.trim() || loading) return;

		let schema: object | undefined;
		if (useSchema) {
			const parsed = validateSchema(schemaText);
			if (!parsed) return;
			schema = parsed;
		}

		setLoading(true);
		setResponse("");

		try {
			const res = await fetch("/api/playground", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ prompt, schema }),
			});

			if (!res.ok) {
				setResponse(`Error: ${res.statusText}`);
				return;
			}

			const reader = res.body?.getReader();
			if (!reader) {
				setResponse("Error: No response body");
				return;
			}

			const decoder = new TextDecoder();
			let fullResponse = "";
			while (true) {
				const { done, value } = await reader.read();
				if (done) break;
				const text = decoder.decode(value, { stream: true });
				fullResponse += text;
				// Try to pretty-print JSON as it streams
				if (useSchema) {
					try {
						const parsed = JSON.parse(fullResponse);
						setResponse(JSON.stringify(parsed, null, 2));
					} catch {
						setResponse(fullResponse);
					}
				} else {
					setResponse(fullResponse);
				}
			}
		} catch (error) {
			setResponse(
				`Error: ${error instanceof Error ? error.message : "Unknown error"}`,
			);
		} finally {
			setLoading(false);
		}
	}

	return (
		<Layout>
			<div className="max-w-4xl mx-auto p-4 space-y-4">
				<h1 className="text-2xl font-bold">OpenAI Playground</h1>

				<div className="space-y-2">
					<label htmlFor="prompt" className="block font-medium">
						Prompt
					</label>
					<textarea
						id="prompt"
						value={prompt}
						onChange={(e) => setPrompt(e.target.value)}
						className="w-full h-32 p-3 border rounded-lg resize-y"
						placeholder="Enter your prompt here..."
					/>
				</div>

				<div className="space-y-2">
					<label className="flex items-center gap-2 cursor-pointer">
						<input
							type="checkbox"
							checked={useSchema}
							onChange={(e) => {
								setUseSchema(e.target.checked);
								if (e.target.checked) {
									validateSchema(schemaText);
								} else {
									setSchemaError(null);
								}
							}}
							className="w-4 h-4"
						/>
						<span className="font-medium">
							Use JSON Schema (structured output)
						</span>
					</label>

					{useSchema && (
						<div className="space-y-2">
							<textarea
								value={schemaText}
								onChange={(e) => handleSchemaChange(e.target.value)}
								className={`w-full h-48 p-3 border rounded-lg resize-y font-mono text-sm ${
									schemaError ? "border-red-500" : ""
								}`}
								placeholder="Enter JSON Schema..."
							/>
							{schemaError && (
								<p className="text-red-500 text-sm">
									Schema error: {schemaError}
								</p>
							)}
						</div>
					)}
				</div>

				<button
					type="button"
					onClick={handleSubmit}
					disabled={loading || !prompt.trim()}
					className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
				>
					{loading ? "Generating..." : "Send"}
				</button>

				<div className="space-y-2">
					<div className="block font-medium">Response</div>
					<div className="w-full min-h-32 p-3 border rounded-lg bg-gray-50 whitespace-pre-wrap">
						{response || (
							<span className="text-gray-400">
								Response will appear here...
							</span>
						)}
					</div>
				</div>
			</div>
		</Layout>
	);
}
