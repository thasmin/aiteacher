// biome-ignore-all lint/suspicious/noConsole: intentional use of console
import Bugsnag from "@bugsnag/js";

export function log(message: string, ...params: unknown[]) {
	if (process.env.NODE_ENV === "test") return;
	console.log(`[${new Date().toISOString()}] ${message}`, ...params);
}

export const mailchimpLog = log;

export function logError(message: string, error?: Error) {
	console.error(`[${new Date().toISOString()}] ${message}`, error);
}

export function startBugsnag() {
	if (process.env.NODE_ENV !== "production") return;
	if (!process.env.BUGSNAG_API_KEY) {
		logError("Bugsnag API key is not set in environment variables");
		return;
	}
	Bugsnag.start({
		apiKey: process.env.BUGSNAG_API_KEY,
		appVersion: process.env.APP_VERSION,
	});
}

export function notifyBugsnag(message: string, error?: Error) {
	const fullMessage = error ? `${message} - ${error.message}` : message;
	logError(`Error to Bugsnag: ${fullMessage}`);
	if (process.env.NODE_ENV === "test") return null;
	if (process.env.NODE_ENV !== "production") console.error(error);
	Bugsnag.notify(error || new Error(message));
	return null;
}
