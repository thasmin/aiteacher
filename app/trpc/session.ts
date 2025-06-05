import { getHeaders } from "@tanstack/react-start/server";
import { auth } from "../lib/auth";
import { createTRPCRouter, publicProcedure } from "./init";

export const sessionRouter = createTRPCRouter({
	getSession: publicProcedure.query(async ({ input }) => {
		const session = await auth.api.getSession({
			headers: getHeaders() as unknown as Headers,
		});
		if (!session) return null;
		return {
			id: session.session.id,
			userId: session.user.id,
			name: session.user.name,
			email: session.user.email,
			isAnonymous: session.user.isAnonymous ?? false,
			stripeCustomerId: session.user.stripe_customer_id,
			role: session.user.role,
			titleId: session.session.title_id ?? undefined,
		};
	}),
});
