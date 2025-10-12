import { $ } from "bun";

const port = process.env.PORT ?? "7332";
const e2eTest = process.env.E2E_TEST ?? "false";
const redisUrl = process.env.REDIS_URL ?? "";
const postgresUrl = process.env.POSTGRES_URL ?? "";

let env = `E2E_TEST=${e2eTest}`;
if (redisUrl) env += ` REDIS_URL=${redisUrl}`;
if (postgresUrl) env += ` POSTGRES_URL=${postgresUrl}`;

await Promise.all([
	$`${env} vite dev --port ${port}`,
	$`${env} bun run --bun --watch src/workers/llmQueueWorker.ts`,
]);
