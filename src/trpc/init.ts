import { initTRPC } from "@trpc/server";
import superjson from "superjson";
import { logError, startBugsnag } from "../../postgres/utils";
import { initializeMigrations } from "../lib/db/migrations";

// Initialize migrations on server startup
if (typeof window === "undefined") {
	// Run only on server, not on client
	initializeMigrations().catch((error) => {
		logError("[Init] Failed to initialize migrations:", error);
		process.exit(1);
	});
}

const t = initTRPC.create({
	transformer: superjson,
});

export const createTRPCRouter = t.router;
export const publicProcedure = t.procedure.use(({ ctx, next }) => {
	startBugsnag();
	return next({ ctx });
});
