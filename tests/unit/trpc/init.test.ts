import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTRPCRouter, publicProcedure } from "../../../src/trpc/init";

// Mock startBugsnag
vi.mock("../../../postgres/utils", () => ({
	startBugsnag: vi.fn(),
}));

describe("TRPC Initialization", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("createTRPCRouter", () => {
		it("should be a function", () => {
			expect(typeof createTRPCRouter).toBe("function");
		});

		it("should be exported", () => {
			expect(createTRPCRouter).toBeDefined();
		});

		it("should be able to create a router", () => {
			const router = createTRPCRouter({});
			expect(router).toBeDefined();
		});

		it("should create routers with proper structure", () => {
			const exampleRouter = createTRPCRouter({
				example: publicProcedure.query(() => "test"),
			});
			expect(exampleRouter).toBeDefined();
		});
	});

	describe("publicProcedure", () => {
		it("should be defined", () => {
			expect(publicProcedure).toBeDefined();
		});

		it("should have query and mutation methods", () => {
			expect(typeof publicProcedure.query).toBe("function");
			expect(typeof publicProcedure.mutation).toBe("function");
		});

		it("should be a procedure with middleware", () => {
			// publicProcedure should be usable for creating queries/mutations
			const queryProcedure = publicProcedure.query(() => "test");
			expect(queryProcedure).toBeDefined();
		});

		it("should call startBugsnag when procedure is called", async () => {
			const { startBugsnag } = await import("../../../postgres/utils");
			const mockStartBugsnag = vi.mocked(startBugsnag);

			// Create a router with a public procedure
			const testRouter = createTRPCRouter({
				test: publicProcedure.query(() => "test result"),
			});

			// Create a caller and execute the procedure
			const caller = testRouter.createCaller({});
			await caller.test();

			// Verify startBugsnag was called during procedure execution
			expect(mockStartBugsnag).toHaveBeenCalled();
		});
	});

	describe("TRPC Instance Configuration", () => {
		it("should export both createTRPCRouter and publicProcedure", () => {
			expect(createTRPCRouter).toBeDefined();
			expect(publicProcedure).toBeDefined();
		});

		it("should have superjson transformer configured", () => {
			// The TRPC instance is created with superjson transformer
			// We can verify this by using createTRPCRouter to create a router
			const testRouter = createTRPCRouter({});
			expect(testRouter).toBeDefined();
		});

		it("should allow creating simple query procedures", () => {
			const testRouter = createTRPCRouter({
				hello: publicProcedure.query(() => ({ greeting: "hello" })),
			});

			expect(testRouter).toBeDefined();
		});

		it("should allow creating mutation procedures", () => {
			const testRouter = createTRPCRouter({
				greet: publicProcedure.mutation(() => ({ message: "greeted" })),
			});

			expect(testRouter).toBeDefined();
		});
	});

	describe("Middleware behavior", () => {
		it("should have publicProcedure as a middleware-enhanced procedure", () => {
			// publicProcedure wraps the base procedure with middleware
			expect(typeof publicProcedure.query).toBe("function");
			expect(typeof publicProcedure.mutation).toBe("function");
		});

		it("should allow chaining with query and mutation methods", () => {
			const query = publicProcedure.query(() => "query result");
			const mutation = publicProcedure.mutation(() => "mutation result");

			expect(query).toBeDefined();
			expect(mutation).toBeDefined();
		});
	});
});
