import { getCookie } from "vinxi/http";
import { getUser } from "./utils";
import { getSubscriptionUrl, isUserSubscribed } from "./stripe";
import { createServerFn } from "@tanstack/start";

export const loadUserSubscribed = createServerFn({ method: "GET" }).handler(
	() => {
		const user = getUser(getCookie("aitSession"));
		if (!user) return false;
		return isUserSubscribed(user.rowid);
	},
);

export const loadSubscriptionUrl = createServerFn({ method: "GET" }).handler(
	() => {
		const user = getUser(getCookie("aitSession"));
		if (!user) return null;
		return getSubscriptionUrl(user.rowid);
	},
);
