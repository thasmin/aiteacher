import { $ } from "bun";

const port = process.env.PORT ?? "7332";
const redisUrl = process.env.REDIS_URL ?? "";
const postgresUrl = process.env.POSTGRES_URL ?? "";

let env = "";
if (redisUrl) env += `REDIS_URL=${redisUrl} `;
if (postgresUrl) env += `POSTGRES_URL=${postgresUrl} `;
// Trim trailing space if env is set
env = env.trim();

await Promise.all([
	env ? $`${env} vite dev --port ${port}` : $`vite dev --port ${port}`,
	env ? $`${env} bun run --bun --watch src/workers/llmQueueWorker.ts` : $`bun run --bun --watch src/workers/llmQueueWorker.ts`,
]);
