import { $ } from "bun";

const port = process.env.PORT ?? "7332";
const e2eTest = process.env.E2E_TEST ?? "false";
const redisUrl = process.env.REDIS_URL ?? "";
const postgresUrl = process.env.POSTGRES_URL ?? "";

// Debug: Log environment variables at startup
// biome-ignore lint/suspicious/noConsole: needed for E2E test debugging
console.log(`[dev-servers.ts] E2E_TEST=${e2eTest}, NODE_ENV=${process.env.NODE_ENV}`);

let env = `E2E_TEST=${e2eTest}`;
if (redisUrl) env += ` REDIS_URL=${redisUrl}`;
if (postgresUrl) env += ` POSTGRES_URL=${postgresUrl}`;

await Promise.all([
	$`${env} vite dev --port ${port}`,
	$`${env} bun run --bun --watch src/workers/llmQueueWorker.ts`,
]);
