import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { createAuthClient } from "better-auth/client";
import { anonymousClient, magicLinkClient } from "better-auth/client/plugins";
import { getSession } from "./auth";
import { isSubscribed } from "./stripeServerFns";

export const loadSession = createServerFn({ method: "GET" }).handler(async () =>
	getSession(),
);

export const authClient = createAuthClient({
	plugins: [anonymousClient(), magicLinkClient()],
});

interface ClientSession {
	session: { id: string; titleId: number | null };
	user: {
		id: string;
		name: string;
		stripe_customer_id: string | null;
		role: string;
	};
}

const toUser = async (session: ClientSession) => {
	if (!session) return null;
	return {
		id: session.session.id,
		userId: session.user.id,
		name: session.user.name,
		stripeCustomerId: session.user.stripe_customer_id,
		role: session.user.role,
		isSubscribed: await isSubscribed(),
		titleId: session.session.titleId ?? 1,
	};
};

const queryFn = () =>
	authClient
		.getSession()
		.then((s) => (s.data ? toUser(s.data as unknown as ClientSession) : null));
export const useSessionQuery = () =>
	useQuery({ queryKey: ["session"], queryFn });

export const useSessionSuspenseQuery = () =>
	useSuspenseQuery({ queryKey: ["session"], queryFn });
