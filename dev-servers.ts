import { $ } from "bun";

const port = process.env.PORT ?? "7332";
const e2eTest = process.env.E2E_TEST ?? "false";

await Promise.all([
	$`E2E_TEST=${e2eTest} vite dev --port ${port}`,
	$`E2E_TEST=${e2eTest} bun run --bun --watch src/workers/llmQueueWorker.ts`,
]);
