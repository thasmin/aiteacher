import { $ } from "bun";

const port = process.env.PORT ?? "7332";
await Promise.all([
	$`vite dev --port ${port}`,
	$`bun run --bun --watch src/workers/llmQueueWorker.ts`,
]);
