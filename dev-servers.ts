import { $ } from "bun";

await Promise.all([
	$`vite dev --port 7332`,
	$`bun run --bun --watch src/workers/llmQueueWorker.ts`,
]);
