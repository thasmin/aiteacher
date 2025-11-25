import { getRequestHeader, getRequestIP } from "@tanstack/react-start/server";
import {
	EventRequest,
	ServerEvent,
	UserData,
} from "facebook-nodejs-business-sdk";
import { notifyBugsnag } from "../../postgres/utils";
import { toError } from "./errors";

/**
 * Send server-side events to Facebook Conversions API
 * Requires FB_CONVERSIONS_ACCESS_TOKEN and FB_CONVERSIONS_PIXEL_ID environment variables
 */
export async function trackFbServerEvent(options: {
	eventName: string;
	email?: string;
	eventSourceUrl?: string;
}): Promise<void> {
	// Only run in production
	if (process.env.NODE_ENV !== "production") return;

	const accessToken = process.env.FB_CONVERSIONS_ACCESS_TOKEN;
	if (!accessToken) {
		notifyBugsnag("FB_CONVERSIONS_ACCESS_TOKEN not set, skipping server event");
		return;
	}

	const pixelId = process.env.FB_CONVERSIONS_PIXEL_ID;
	if (!pixelId) {
		notifyBugsnag("FB_CONVERSIONS_PIXEL_ID not set, skipping server event");
		return;
	}

	try {
		const userData = new UserData();
		if (options.email) userData.setEmail(options.email);
		userData.setClientIpAddress(getRequestIP() || "");
		userData.setClientUserAgent(getRequestHeader("user-agent") || "");

		const serverEvent = new ServerEvent();
		serverEvent.setEventName(options.eventName);
		serverEvent.setEventTime(Math.floor(Date.now() / 1000));
		serverEvent.setUserData(userData);
		serverEvent.setActionSource("website");

		if (options.eventSourceUrl) {
			serverEvent.setEventSourceUrl(options.eventSourceUrl);
		}

		const eventRequest = new EventRequest(accessToken, pixelId);
		eventRequest.setEvents([serverEvent]);

		await eventRequest.execute();
	} catch (error) {
		notifyBugsnag("Failed to send Facebook server event:", toError(error));
	}
}
