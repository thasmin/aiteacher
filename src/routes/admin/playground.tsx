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

function PlaygroundPage() {
	const [prompt, setPrompt] = useState("");
	const [response, setResponse] = useState("");
	const [loading, setLoading] = useState(false);

	async function handleSubmit() {
		if (!prompt.trim() || loading) return;

		setLoading(true);
		setResponse("");

		try {
			const res = await fetch("/api/playground", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ prompt }),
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
			while (true) {
				const { done, value } = await reader.read();
				if (done) break;
				const text = decoder.decode(value, { stream: true });
				setResponse((prev) => prev + text);
			}
		} catch (error) {
			setResponse(`Error: ${error instanceof Error ? error.message : "Unknown error"}`);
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

				<button
					type="button"
					onClick={handleSubmit}
					disabled={loading || !prompt.trim()}
					className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
				>
					{loading ? "Generating..." : "Send"}
				</button>

				<div className="space-y-2">
					<label className="block font-medium">Response</label>
					<div className="w-full min-h-32 p-3 border rounded-lg bg-gray-50 whitespace-pre-wrap">
						{response || (
							<span className="text-gray-400">Response will appear here...</span>
						)}
					</div>
				</div>
			</div>
		</Layout>
	);
}
