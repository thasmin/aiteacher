import { vi } from "vitest";
import { latitude } from "../../src/lib/openai/common";

interface MockLatitudeResponse {
	response: {
		streamType: "object" | "text";
		object?: unknown;
		text?: string;
	};
}

// TODO: put this code in the same place as where this is mocked in tests/setup.ts
const globalLatitudeMock = vi.mocked<any>(latitude.prompts.run);

export function mockLatitudeSuccess(response: MockLatitudeResponse) {
	globalLatitudeMock.mockResolvedValueOnce(Promise.resolve(response));
}

export function mockLatitudeError(error: Error) {
	globalLatitudeMock.mockImplementation(() => {
		return Promise.reject(error);
	});
}
