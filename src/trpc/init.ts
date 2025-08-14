import { initTRPC } from "@trpc/server";
import superjson from "superjson";
import { startBugsnag } from "../../postgres/utils";

const t = initTRPC.create({
	transformer: superjson,
});

export const createTRPCRouter = t.router;
export const publicProcedure = t.procedure.use(({ ctx, next }) => {
	startBugsnag();
	return next({ ctx });
});
