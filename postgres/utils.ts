export function log(message: string) {
	// biome-ignore lint/suspicious/noConsoleLog: intentional logging
	console.log(`[${new Date().toISOString()}] ${message}`);
}

export function logError(message: string) {
	console.error(`[${new Date().toISOString()}] ${message}`);
}
