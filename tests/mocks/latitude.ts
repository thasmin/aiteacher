import { vi } from "vitest";
import { latitude } from "../../src/lib/openai/common";

export interface MockLatitudeResponse {
	response: {
		streamType: "object" | "text";
		object?: unknown;
		text?: string;
	};
}

export const mockLatitudeResponses = {
	flashcards: {
		success: {
			response: {
				streamType: "object" as const,
				object: {
					flashcards: [
						{
							front: "What is React?",
							back: "A JavaScript library for building user interfaces",
							justification: "This tests basic React knowledge",
						},
						{
							front: "What is a component?",
							back: "A reusable piece of UI that can accept props and return JSX",
							justification: "Components are fundamental to React architecture",
						},
					],
				},
			},
		},
		empty: {
			response: {
				streamType: "object" as const,
				object: {
					flashcards: [],
				},
			},
		},
		error: null,
	},

	questions: {
		multipleChoice: {
			response: {
				streamType: "object" as const,
				object: {
					questions: [
						{
							text: "What is the primary purpose of React?",
							type: "multiple_choice",
							options: [
								"Building user interfaces",
								"Database management",
								"Server-side rendering",
								"File processing",
							],
							correctOption: 0,
						},
					],
				},
			},
		},
		shortAnswer: {
			response: {
				streamType: "object" as const,
				object: {
					questions: [
						{
							text: "Explain the concept of state in React.",
							type: "short_answer",
						},
					],
				},
			},
		},
		error: null,
	},

	feedback: {
		positive: {
			response: {
				streamType: "text" as const,
				text: "Excellent answer! You demonstrate a clear understanding of the concept.",
			},
		},
		constructive: {
			response: {
				streamType: "text" as const,
				text: "Good attempt, but consider these improvements: [specific feedback]",
			},
		},
		error: null,
	},

	lesson: {
		success: {
			response: {
				streamType: "text" as const,
				text: "This is a comprehensive lesson about React fundamentals...",
			},
		},
		error: null,
	},
};

export class MockLatitude {
	prompts = {
		run: vi.fn(),
	};
}

// TODO: put this code in the same place as where this is mocked in tests/setup.ts
// biome-ignore lint/suspicious/noExplicitAny: type is detailed and unnecessary
const globalLatitudeMock = vi.mocked<any>(latitude.prompts.run);

export function mockLatitudeSuccess(response: MockLatitudeResponse) {
	globalLatitudeMock.mockImplementation(() => {
		return Promise.resolve(response);
	});
}

export function mockLatitudeError(error: Error) {
	globalLatitudeMock.mockImplementation(() => {
		return Promise.reject(error);
	});
}
