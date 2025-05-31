import { getSession } from "../lib/auth";
import { createTRPCRouter, publicProcedure } from "./init";

export const sessionRouter = createTRPCRouter({
	getSession: publicProcedure.query(getSession),
});
