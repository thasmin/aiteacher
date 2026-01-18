import { initTRPC } from "@trpc/server";
import superjson from "superjson";
import { startBugsnag } from "../../postgres/utils";

const t = initTRPC.create({
	transformer: superjson,
	errorFormatter: ({ shape, error }) => {
		// Extract cause data - TRPC wraps cause in an Error object,
		// but the original data is available as properties on the Error
		let causeData: unknown;
		if (error.cause) {
			// If cause is an Error, try to extract properties from it
			// TRPC creates the Error with Object.assign(new Error(), cause)
			// So our original object properties are on the Error object
			const cause = error.cause as unknown as Record<string, unknown>;
			if (cause.titleId !== undefined) {
				causeData = {
					titleId: cause.titleId,
					titleName: cause.titleName,
					titleSlug: cause.titleSlug,
					price: cause.price,
					currency: cause.currency,
				};
			}
		}
		return {
			...shape,
			data: {
				...shape.data,
				// Include the cause data if it exists (for FORBIDDEN errors with purchase info)
				cause: causeData,
			},
		};
	},
});

export const createTRPCRouter = t.router;
export const publicProcedure = t.procedure.use(({ ctx, next }) => {
	startBugsnag();
	return next({ ctx });
});
