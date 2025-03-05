import { getCookie } from "vinxi/http";
import { getUser } from "./utils";
import { getSubscriptionUrl, isUserSubscribed } from "./stripe";
import { createServerFn } from "@tanstack/react-start";

export const loadUserSubscribed = createServerFn({ method: "GET" }).handler(
	async () => {
		const user = await getUser(getCookie("aitSession"));
		if (!user) return null;
		return isUserSubscribed(user.id);
	},
);

export const loadSubscriptionUrl = createServerFn({ method: "GET" }).handler(
	async () => {
		const user = await getUser(getCookie("aitSession"));
		if (!user) return null;
		return getSubscriptionUrl(user.id);
	},
);
