/**
 * Utility functions for type-safe error handling in strict mode
 */

/**
 * Converts an unknown error to an Error instance.
 * If the error is already an Error, returns it as-is.
 * Otherwise, creates a new Error with the error's string representation.
 */
export function toError(error: unknown): Error {
	if (error instanceof Error) {
		return error;
	}
	return new Error(getErrorMessage(error));
}

/**
 * Gets the error message from an unknown error.
 * Useful for displaying error messages to users.
 */
export function getErrorMessage(error: unknown): string {
	if (error instanceof Error) {
		return error.message;
	}
	if (typeof error === "string") {
		return error;
	}
	if (error && typeof error === "object" && "message" in error) {
		return String(error.message);
	}
	return String(error);
}
