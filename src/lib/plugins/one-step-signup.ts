import type { BetterAuthPlugin } from "@better-auth/core";
import { createAuthEndpoint } from "@better-auth/core/middleware";
import { getSessionFromCtx } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import * as z from "zod";

export interface OneStepSignUpOptions {
	/**
	 * Rate limit configuration.
	 *
	 * @default {
	 *  window: 60,
	 *  max: 10,
	 * }
	 */
	rateLimit?:
		| {
				window: number;
				max: number;
		  }
		| undefined;
	/**
	 * Hook called after successful sign up
	 */
	onSignUp?:
		| ((data: {
				user: {
					id: string;
					email: string;
					emailVerified: boolean;
					name: string;
					image: string | null | undefined;
					createdAt: Date;
					updatedAt: Date;
				};
				session: {
					id: string;
					userId: string;
					token: string;
					expiresAt: Date;
					ipAddress?: string | undefined;
					userAgent?: string | undefined;
				};
				isNewUser: boolean;
		  }) => Promise<void> | void)
		| undefined;
}

const oneStepSignUpBodySchema = z.object({
	email: z.email().meta({
		description: "Email address to sign up with",
	}),
	name: z
		.string()
		.meta({
			description:
				'User display name. Only used if the user is registering for the first time. Eg: "my-name"',
		})
		.optional(),
});

export const oneStepSignUp = (options?: OneStepSignUpOptions) => {
	const opts = {
		rateLimit: {
			window: 60,
			max: 10,
		},
		...options,
	} satisfies OneStepSignUpOptions;

	return {
		id: "one-step-sign-up",
		endpoints: {
			/**
			 * ### Endpoint
			 *
			 * POST `/sign-up/one-step`
			 *
			 * ### API Methods
			 *
			 * **server:**
			 * `auth.api.oneStepSignUp`
			 *
			 * **client:**
			 * `authClient.oneStepSignUp`
			 *
			 * @description Sign up with just an email address. Creates a new user account.
			 */
			oneStepSignUp: createAuthEndpoint(
				"/sign-up/one-step",
				{
					method: "POST",
					requireHeaders: true,
					body: oneStepSignUpBodySchema,
					metadata: {
						openapi: {
							operationId: "oneStepSignUp",
							description:
								"Sign up with email address, automatically creating user account",
							responses: {
								200: {
									description: "Success",
									content: {
										"application/json": {
											schema: {
												type: "object",
												properties: {
													user: {
														$ref: "#/components/schemas/User",
													},
													session: {
														$ref: "#/components/schemas/Session",
													},
												},
											},
										},
									},
								},
							},
						},
					},
				},
				async (ctx) => {
					const { email, name } = ctx.body;

					// Check if there's an existing session
					const existingSessionData = await getSessionFromCtx(ctx);

					let isNewUser = false;
					type UserData = Awaited<
						ReturnType<typeof ctx.context.internalAdapter.findUserByEmail>
					>;
					let user: NonNullable<UserData>["user"] | null = null;

					// Check if email is already taken by a different user
					const existingUserData =
						await ctx.context.internalAdapter.findUserByEmail(email);

					// If there's an existing anonymous session, update it with the email
					if (existingSessionData?.user?.isAnonymous) {
						if (
							existingUserData?.user &&
							existingUserData.user.id !== existingSessionData.user.id
						) {
							return ctx.json(
								{
									error:
										"That email address is already taken. Please login instead.",
								},
								{ status: 400 },
							);
						}

						// Update the anonymous user with the email
						user = await ctx.context.internalAdapter.updateUser(
							existingSessionData.user.id,
							{
								email: email,
								emailVerified: true,
								name: name || "",
								isAnonymous: false,
							},
						);

						if (!user) {
							return ctx.json(
								{ error: "Failed to update user" },
								{ status: 500 },
							);
						}

						isNewUser = true;

						// Reuse the existing session instead of creating a new one
						await setSessionCookie(ctx, {
							session: existingSessionData.session,
							user,
						});

						// Call onSignUp hook if provided
						if (opts.onSignUp) {
							await opts.onSignUp({
								user: {
									id: user.id,
									email: user.email,
									emailVerified: user.emailVerified,
									name: user.name,
									image: user.image ?? undefined,
									createdAt: user.createdAt,
									updatedAt: user.updatedAt,
								},
								session: {
									id: existingSessionData.session.id,
									userId: existingSessionData.session.userId,
									token: existingSessionData.session.token,
									expiresAt: existingSessionData.session.expiresAt,
									ipAddress: existingSessionData.session.ipAddress ?? undefined,
									userAgent: existingSessionData.session.userAgent ?? undefined,
								},
								isNewUser,
							});
						}

						return ctx.json({
							user: {
								id: user.id,
								email: user.email,
								emailVerified: user.emailVerified,
								name: user.name,
								image: user.image ?? null,
								createdAt: user.createdAt,
								updatedAt: user.updatedAt,
							},
							session: {
								token: existingSessionData.session.token,
							},
						});
					}

					if (existingUserData?.user) {
						// User already exists - don't allow sign in
						return ctx.json(
							{
								error:
									"An account with this email already exists. Please use the login page to sign in.",
							},
							{ status: 400 },
						);
					}

					// Create new user
					const newUser = await ctx.context.internalAdapter.createUser({
						email: email,
						emailVerified: true,
						name: name || "",
						isAnonymous: false,
					});
					isNewUser = true;
					user = newUser;
					if (!user) {
						return ctx.json(
							{ error: "Failed to create user" },
							{ status: 500 },
						);
					}

					// At this point, user should never be null, but TypeScript doesn't know that
					if (!user) {
						return ctx.json(
							{ error: "Failed to find or create user" },
							{ status: 500 },
						);
					}

					const session = await ctx.context.internalAdapter.createSession(
						user.id,
						ctx,
					);

					if (!session) {
						return ctx.json(
							{ error: "Failed to create session" },
							{ status: 500 },
						);
					}

					await setSessionCookie(ctx, {
						session,
						user,
					});

					// Call onSignUp hook if provided
					if (opts.onSignUp) {
						await opts.onSignUp({
							user: {
								id: user.id,
								email: user.email,
								emailVerified: user.emailVerified,
								name: user.name,
								image: user.image ?? undefined,
								createdAt: user.createdAt,
								updatedAt: user.updatedAt,
							},
							session: {
								id: session.id,
								userId: session.userId,
								token: session.token,
								expiresAt: session.expiresAt,
								ipAddress: session.ipAddress ?? undefined,
								userAgent: session.userAgent ?? undefined,
							},
							isNewUser,
						});
					}

					return ctx.json({
						user: {
							id: user.id,
							email: user.email,
							emailVerified: user.emailVerified,
							name: user.name,
							image: user.image ?? null,
							createdAt: user.createdAt,
							updatedAt: user.updatedAt,
						},
						session: {
							token: session.token,
						},
					});
				},
			),
		},
		rateLimit: [
			{
				pathMatcher(path) {
					return path.startsWith("/sign-up/one-step");
				},
				window: opts.rateLimit?.window || 60,
				max: opts.rateLimit?.max || 10,
			},
		],
	} satisfies BetterAuthPlugin;
};
