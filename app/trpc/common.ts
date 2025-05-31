import { TRPCError } from "@trpc/server";
import { getSession } from "../lib/auth";
import { publicProcedure } from "./init";

export const authedProcedure = publicProcedure.use(async ({ ctx, next }) => {
	const session = await getSession();
	if (!session) throw new TRPCError({ code: "UNAUTHORIZED" });
	return next({ ctx: { ...ctx, session } });
});
