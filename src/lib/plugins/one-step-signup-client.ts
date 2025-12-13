import type { BetterAuthClientPlugin } from "better-auth/client";

export const oneStepSignUpClient = () => {
	return {
		id: "one-step-sign-up",
		$InferServerPlugin: {} as ReturnType<
			typeof import("./one-step-signup").oneStepSignUp
		>,
		getActions: ($fetch) => ({
			oneStepSignUp: async (data: { email: string; name?: string }) => {
				return await $fetch<{
					user: {
						id: string;
						email: string;
						emailVerified: boolean;
						name: string;
						image: string | null;
						createdAt: Date;
						updatedAt: Date;
					};
					session: {
						token: string;
					};
				}>("/sign-up/one-step", {
					method: "POST",
					body: data,
				});
			},
		}),
	} satisfies BetterAuthClientPlugin;
};
