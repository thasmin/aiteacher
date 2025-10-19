import { $ } from "bun";

const port = process.env.PORT ?? "7332";
const redisUrl = process.env.REDIS_URL ?? "";
const postgresUrl = process.env.POSTGRES_URL ?? "";

let env = "";
if (redisUrl) env += `REDIS_URL=${redisUrl} `;
if (postgresUrl) env += `POSTGRES_URL=${postgresUrl} `;
env = env.trim();
if (env.length > 0) env += " ";

await Promise.all([
	$`${env} bun run --bun vite dev --port ${port}`,
	$`${env} bun run --bun --watch src/workers/llmQueueWorker.ts`,
]);
