import { beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod/v4";

// Mock OpenAI streaming interface
const createMockStreamInstance = () => {
	const mockInstance = {
		on: vi.fn().mockReturnThis(),
		finalResponse: vi
			.fn()
			.mockResolvedValue({ output_parsed: "mock response" }),
	};
	return mockInstance;
};

const mockOpenAI = {
	responses: {
		stream: vi.fn(),
	},
};

// Mock the common module
vi.mock("../../../../src/lib/openai/common", () => ({
	openai: mockOpenAI,
	zodTextFormat: vi.fn().mockReturnValue({ type: "json_schema" }),
}));

// Mock Bugsnag
vi.mock("../../../../postgres/utils", () => ({
	notifyBugsnag: vi.fn(),
}));

describe("llmStream with ZodString schema", () => {
	let llmStream: any;

	beforeEach(async () => {
		vi.clearAllMocks();
		llmStream = await import("../../../../src/lib/openai/llm").then(
			(mod) => mod.llmStream,
		);
	});

	describe("ZodString Response Schema Handling", () => {
		it("should handle ZodString schemas correctly in onDelta", async () => {
			// Setup test data
			const parameters = z.object({
				input: z.string(),
			});
			const responseSchema = z.string(); // This is the key - ZodString schema
			const onDelta = vi.fn();
			const onComplete = vi.fn();

			// Create the streaming function
			const streamFn = llmStream({
				name: "test-operation",
				config: { model: "gpt-4o-mini" },
				template: "Test prompt: {{input}}",
				parameters,
				responseSchema,
			});

			// Setup mock stream instance and capture handlers
			const capturedHandlers: any = {};
			const mockStreamInstance = createMockStreamInstance();
			mockStreamInstance.on.mockImplementation(
				(event: string, handler: any) => {
					capturedHandlers[event] = handler;
					return mockStreamInstance; // Return this for chaining
				},
			);
			mockOpenAI.responses.stream.mockReturnValue(mockStreamInstance);

			// Execute the streaming function
			const promise = streamFn(
				{ input: "test input" },
				{ onDelta, onComplete },
			);

			// The bug was here: ZodString deltas should be passed directly, not through JSON parser
			// Simulate the delta event with text chunks
			const deltaEvent = { delta: "Hello " };
			capturedHandlers["response.output_text.delta"]?.(deltaEvent);

			// Verify onDelta was called with the raw delta text (not parsed JSON)
			expect(onDelta).toHaveBeenCalledWith("Hello ");

			// Simulate another delta
			const deltaEvent2 = { delta: "World!" };
			capturedHandlers["response.output_text.delta"]?.(deltaEvent2);

			expect(onDelta).toHaveBeenCalledWith("World!");
			expect(onDelta).toHaveBeenCalledTimes(2);

			await promise;
		});

		it("should handle ZodString schemas correctly in onComplete", async () => {
			const parameters = z.object({
				input: z.string(),
			});
			const responseSchema = z.string(); // ZodString schema
			const onDelta = vi.fn();
			const onComplete = vi.fn();

			const streamFn = llmStream({
				name: "test-operation",
				config: { model: "gpt-4o-mini" },
				template: "Test prompt: {{input}}",
				parameters,
				responseSchema,
			});

			const capturedHandlers: any = {};
			const mockStreamInstance = createMockStreamInstance();
			mockStreamInstance.on.mockImplementation(
				(event: string, handler: any) => {
					capturedHandlers[event] = handler;
					return mockStreamInstance;
				},
			);
			mockOpenAI.responses.stream.mockReturnValue(mockStreamInstance);

			const promise = streamFn(
				{ input: "test input" },
				{ onDelta, onComplete },
			);

			// The bug was here: ZodString completion should use event.text, not parser.getObjects()
			// Simulate the completion event
			const doneEvent = { text: "Hello World! This is the complete text." };
			capturedHandlers["response.output_text.done"]?.(doneEvent);

			// Verify onComplete was called with the complete text (not parsed JSON)
			expect(onComplete).toHaveBeenCalledWith(
				"Hello World! This is the complete text.",
			);

			await promise;
		});

		it("should handle empty string deltas for ZodString schemas", async () => {
			const parameters = z.object({ input: z.string() });
			const responseSchema = z.string();
			const onDelta = vi.fn();

			const streamFn = llmStream({
				name: "test-operation",
				config: { model: "gpt-4o-mini" },
				template: "{{input}}",
				parameters,
				responseSchema,
			});

			const capturedHandlers: any = {};
			const mockStreamInstance = createMockStreamInstance();
			mockStreamInstance.on.mockImplementation(
				(event: string, handler: any) => {
					capturedHandlers[event] = handler;
					return mockStreamInstance;
				},
			);
			mockOpenAI.responses.stream.mockReturnValue(mockStreamInstance);

			const promise = streamFn({ input: "test" }, { onDelta });

			// Test empty delta
			capturedHandlers["response.output_text.delta"]?.({ delta: "" });
			expect(onDelta).toHaveBeenCalledWith("");

			await promise;
		});
	});

	describe("ZodObject Response Schema Handling", () => {
		it("should use IncompleteJsonParser for ZodObject schemas", async () => {
			const parameters = z.object({
				input: z.string(),
			});
			const responseSchema = z.object({
				result: z.string(),
				score: z.number(),
			}); // ZodObject schema
			const onDelta = vi.fn();
			const onComplete = vi.fn();

			const streamFn = llmStream({
				name: "test-operation",
				config: { model: "gpt-4o-mini" },
				template: "Test prompt: {{input}}",
				parameters,
				responseSchema,
			});

			const capturedHandlers: any = {};
			const mockStreamInstance = createMockStreamInstance();
			mockStreamInstance.on.mockImplementation(
				(event: string, handler: any) => {
					capturedHandlers[event] = handler;
					return mockStreamInstance;
				},
			);
			mockOpenAI.responses.stream.mockReturnValue(mockStreamInstance);

			const promise = streamFn(
				{ input: "test input" },
				{ onDelta, onComplete },
			);

			// For ZodObject, delta events should go through JSON parser
			// Use valid JSON to avoid parser errors
			capturedHandlers["response.output_text.delta"]?.({
				delta: '{"result":"test"',
			});

			// Verify onDelta was called (exact behavior depends on parser)
			expect(onDelta).toHaveBeenCalled();

			// Simulate completion - for ZodObject, should use parser.getObjects()
			capturedHandlers["response.output_text.delta"]?.({
				delta: "}",
			});
			capturedHandlers["response.output_text.done"]?.({
				text: "unused for objects",
			});

			// For ZodObject, onComplete should be called with parser.getObjects()
			expect(onComplete).toHaveBeenCalledWith({ result: "test" });

			await promise;
		});

		it("should handle null/undefined delta values gracefully for ZodString schemas", async () => {
			const parameters = z.object({ input: z.string() });
			const responseSchema = z.string();
			const onDelta = vi.fn();

			const streamFn = llmStream({
				name: "test-operation",
				config: { model: "gpt-4o-mini" },
				template: "{{input}}",
				parameters,
				responseSchema,
			});

			const capturedHandlers: any = {};
			const mockStreamInstance = createMockStreamInstance();
			mockStreamInstance.on.mockImplementation(
				(event: string, handler: any) => {
					capturedHandlers[event] = handler;
					return mockStreamInstance;
				},
			);
			mockOpenAI.responses.stream.mockReturnValue(mockStreamInstance);

			const promise = streamFn({ input: "test" }, { onDelta });

			// Test undefined delta (should not crash)
			capturedHandlers["response.output_text.delta"]?.({ delta: undefined });
			expect(onDelta).toHaveBeenCalledWith(undefined);

			await promise;
		});
	});
});
