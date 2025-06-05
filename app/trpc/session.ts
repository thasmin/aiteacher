import z from "zod";
import { auth } from "../lib/auth";
import { isUserSubscribed } from "../lib/stripe";
import { createTRPCRouter, publicProcedure } from "./init";

export const sessionRouter = createTRPCRouter({
	getSession: publicProcedure.input(z.string()).query(async ({ input }) => {
		const headers = new Headers({ cookie: input });
		const session = await auth.api.getSession({ headers });
		if (!session) return null;
		return {
			id: session.session.id,
			userId: session.user.id,
			name: session.user.name,
			email: session.user.email,
			isSubscribed: await isUserSubscribed(session.user.id).then(
				(u) => u.isSubscribed,
			),
			stripeCustomerId: session.user.stripe_customer_id,
			role: session.user.role,
			titleId: session.session.title_id ?? undefined,
		};
	}),
});
