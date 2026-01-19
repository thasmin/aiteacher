import type LogRocket from "logrocket";

let initialized = false;
let logRocketInstance: typeof LogRocket | null = null;

/** Reset tracking state - only for testing */
export function _resetTracking() {
	initialized = false;
	logRocketInstance = null;
}

/** Initialize tracking scripts - call only on client after hydration */
export async function initTracking() {
	if (typeof window === "undefined" || initialized) return;
	initialized = true;

	// LogRocket
	const logRocketModule = await import("logrocket");
	logRocketInstance = logRocketModule.default;
	logRocketInstance.init("1fghhz/matter");

	// Google Tag Manager
	const gtmScript = document.createElement("script");
	gtmScript.async = true;
	gtmScript.src = "https://www.googletagmanager.com/gtag/js?id=AW-1044703253";
	document.head.appendChild(gtmScript);

	// Google Analytics
	window.dataLayer = window.dataLayer || [];
	function gtag(...args: unknown[]) {
		window.dataLayer.push(args);
	}
	gtag("js", new Date());
	gtag("config", "AW-1044703253");

	// Facebook Pixel
	((
		f: Window & { fbq?: FacebookPixel; _fbq?: FacebookPixel },
		b: Document,
		e: string,
		v: string,
	) => {
		if (f.fbq) return;
		const n: FacebookPixel = (...args: unknown[]) => {
			n.callMethod ? n.callMethod(...args) : n.queue.push(args);
		};
		n.push = n;
		n.loaded = true;
		n.version = "2.0";
		n.queue = [];
		if (!f._fbq) f._fbq = n;
		f.fbq = n;
		const t = b.createElement(e) as HTMLScriptElement;
		t.async = true;
		t.src = v;
		const s = b.getElementsByTagName(e)[0];
		s.parentNode?.insertBefore(t, s);
	})(
		window,
		document,
		"script",
		"https://connect.facebook.net/en_US/fbevents.js",
	);
	window.fbq?.("init", "1075861671324242");
	window.fbq?.("track", "PageView");
}

/** Identify a user in LogRocket */
export function identifyUser(user: {
	userId: string;
	name: string;
	email: string;
}) {
	if (!logRocketInstance) return;
	logRocketInstance.identify(user.userId, {
		name: user.name,
		email: user.email,
	});
}

/** Track an event in LogRocket */
export function trackEvent(
	eventType: string,
	metadata?: Record<
		string,
		| string
		| number
		| boolean
		| string[]
		| number[]
		| boolean[]
		| null
		| undefined
	>,
) {
	if (!logRocketInstance) return;
	logRocketInstance.track(eventType, metadata);
}

interface FacebookPixel {
	(...args: unknown[]): void;
	callMethod?: (...args: unknown[]) => void;
	queue: unknown[][];
	push: FacebookPixel;
	loaded: boolean;
	version: string;
}

declare global {
	interface Window {
		dataLayer: unknown[];
		fbq?: FacebookPixel;
		_fbq?: FacebookPixel;
	}
}
