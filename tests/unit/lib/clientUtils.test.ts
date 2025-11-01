import { describe, expect, it } from "vitest";
import { properCase } from "../../../src/lib/clientUtils";

describe("Client Utilities", () => {
	describe("properCase", () => {
		it("should convert single word to proper case", () => {
			expect(properCase("hello")).toBe("Hello");
			expect(properCase("WORLD")).toBe("World");
			expect(properCase("tEsT")).toBe("Test");
		});

		it("should convert multiple words to proper case", () => {
			expect(properCase("hello world")).toBe("Hello World");
			expect(properCase("JAVASCRIPT FUNDAMENTALS")).toBe(
				"Javascript Fundamentals",
			);
			expect(properCase("react native development")).toBe(
				"React Native Development",
			);
		});

		it("should handle mixed case input", () => {
			expect(properCase("hELLo WoRLd")).toBe("Hello World");
			expect(properCase("jAvAsCrIpT")).toBe("Javascript");
		});

		it("should handle empty string", () => {
			expect(properCase("")).toBe("");
		});

		it("should handle single character", () => {
			expect(properCase("a")).toBe("A");
			expect(properCase("Z")).toBe("Z");
		});

		it("should handle strings with extra spaces", () => {
			expect(properCase("hello  world")).toBe("Hello  World");
			expect(properCase(" hello world ")).toBe(" Hello World ");
		});

		it("should handle special characters", () => {
			expect(properCase("hello-world")).toBe("Hello-world");
			expect(properCase("test_case")).toBe("Test_case");
		});
	});
});
