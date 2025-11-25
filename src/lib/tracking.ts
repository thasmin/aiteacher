import { notifyBugsnag } from "../../postgres/utils";
import { toError } from "./errors";

export const facebookPixel = import.meta.env.PROD
	? `
!function(f,b,e,v,n,t,s)
{if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};
if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];
s.parentNode.insertBefore(t,s)}(window, document,'script',
'https://connect.facebook.net/en_US/fbevents.js');
fbq('init', '1075861671324242');
fbq('track', 'PageView');
`
	: "";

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
		const { EventRequest, ServerEvent, UserData } = await import(
			"facebook-nodejs-business-sdk"
		);
		const { getRequestHeader, getRequestIP } = await import(
			"@tanstack/react-start/server"
		);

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

export const gtmTag = import.meta.env.PROD
	? {
			async: true,
			src: "https://www.googletagmanager.com/gtag/js?id=AW-1044703253",
		}
	: {};

export const googleTag = import.meta.env.PROD
	? `
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', 'AW-1044703253');
`
	: "";
