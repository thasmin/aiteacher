import { getEvent } from "@tanstack/react-start/server";
import { initTRPC } from "@trpc/server";
import superjson from "superjson";
import type { LLMQueue } from "../lib/queue/queue";

// Type for Cloudflare environment bindings
interface CloudflareEnv {
	LLM_QUEUE?: LLMQueue;
}

// Get queue from Cloudflare context (returns undefined in non-Cloudflare environments)
function getQueueFromContext(): LLMQueue | undefined {
	try {
		const event = getEvent();
		const env = (event?.context as { cloudflare?: { env?: CloudflareEnv } })
			?.cloudflare?.env;
		return env?.LLM_QUEUE;
	} catch {
		return undefined;
	}
}

const t = initTRPC.create({
	transformer: superjson,
});

export const createTRPCRouter = t.router;
export const publicProcedure = t.procedure.use(({ ctx, next }) => {
	const queue = getQueueFromContext();
	return next({ ctx: { ...ctx, queue } });
});
