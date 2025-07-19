import { createServerFn } from "@tanstack/react-start";
import { createAuthClient } from "better-auth/client";
import {
	anonymousClient,
	emailOTPClient,
	magicLinkClient,
} from "better-auth/client/plugins";
import { getSession } from "./auth";

export const loadSession = createServerFn({ method: "GET" }).handler(async () =>
	getSession(),
);

export const authClient = createAuthClient({
	plugins: [anonymousClient(), magicLinkClient(), emailOTPClient()],
});
