import { $ } from "bun";

const port = process.env.PORT ?? "7332";
const redisUrl = process.env.REDIS_URL ?? "";
const postgresUrl = process.env.POSTGRES_URL ?? "";
const env = {
	...process.env,
	PORT: port,
	REDIS_URL: redisUrl,
	POSTGRES_URL: postgresUrl,
};

await Promise.all([
	$`bun run --bun vite dev --port ${port}`.env(env),
	$`bun run --bun --watch src/workers/llmQueueWorker.ts`.env(env),
]);
