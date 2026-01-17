import { createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import * as z from "zod";

const e2eSignInBodySchema = z.object({
	userId: z.string(),
});

/**
 * E2E test-only plugin that allows signing in as any user by ID.
 * Only active when NODE_ENV=test.
 */
export const e2eSignIn = () => {
	return {
		id: "e2e-sign-in",
		endpoints: {
			e2eSignIn: createAuthEndpoint(
				"/e2e-sign-in",
				{
					method: "POST",
					body: e2eSignInBodySchema,
				},
				async (ctx) => {
					// Only allow in test environment
					if (process.env.NODE_ENV !== "test") {
						return ctx.json({ error: "Not available" }, { status: 404 });
					}

					const { userId } = ctx.body;

					// Get user from database
					const user = await ctx.context.internalAdapter.findUserById(userId);
					if (!user) {
						return ctx.json(
							{ error: `User not found: ${userId}` },
							{ status: 404 },
						);
					}

					// Create session
					const session =
						await ctx.context.internalAdapter.createSession(userId);
					if (!session) {
						return ctx.json(
							{ error: "Failed to create session" },
							{ status: 500 },
						);
					}

					// Set session cookie
					await setSessionCookie(ctx, { session, user });

					return ctx.json({
						success: true,
						user: {
							id: user.id,
							email: user.email,
							name: user.name,
							role: (user as { role?: string }).role,
						},
					});
				},
			),
		},
	};
};
