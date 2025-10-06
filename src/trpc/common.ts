import { getRequestHeaders } from "@tanstack/react-start/server";
import { TRPCError } from "@trpc/server";
import { auth } from "../lib/auth";
import { publicProcedure } from "./init";

const toUser = (
	session: NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>,
) => {
	return {
		id: session.session.id,
		userId: session.user.id,
		name: session.user.name,
		email: session.user.email,
		stripeCustomerId: session.user.stripe_customer_id,
		role: session.user.role,
		isAnonymous: session.user.isAnonymous,
	};
};

export const authedProcedure = publicProcedure.use(async ({ ctx, next }) => {
	const session = await auth.api.getSession({
		headers: getRequestHeaders() as unknown as Headers,
	});
	if (!session) throw new TRPCError({ code: "UNAUTHORIZED" });
	return next({ ctx: { ...ctx, session: toUser(session) } });
});

export const adminProcedure = authedProcedure.use(async ({ ctx, next }) => {
	if (ctx.session.role !== "admin") {
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "Admin access required",
		});
	}
	return next({ ctx });
});
