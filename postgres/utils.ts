// biome-ignore-all lint/suspicious/noConsole: intentional use of console
import Bugsnag from "@bugsnag/js";

export function log(message: string) {
	console.log(`[${new Date().toISOString()}] ${message}`);
}

export function logError(message: string) {
	console.error(`[${new Date().toISOString()}] ${message}`);
}

export function notifyBugsnag(message: string, error?: Error) {
	const fullMessage = error ? `${message} - ${error.message}` : message;
	console.error(`[${new Date().toISOString()}] Bugsnag Error: ${fullMessage}`);
	Bugsnag.notify(error || new Error(message));
}
