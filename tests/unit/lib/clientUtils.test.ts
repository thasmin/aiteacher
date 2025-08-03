import { describe, expect, it } from "vitest";
import { properCase, scoreBG } from "../../../src/lib/clientUtils";

describe("Client Utilities", () => {
	describe("scoreBG", () => {
		it("should return empty string for null score", () => {
			expect(scoreBG(null)).toBe("");
		});

		it("should return empty string for zero score", () => {
			expect(scoreBG(0)).toBe("");
		});

		it("should return green background for scores 90 and above", () => {
			expect(scoreBG(90)).toBe("bg-[#EEFFCB]");
			expect(scoreBG(95)).toBe("bg-[#EEFFCB]");
			expect(scoreBG(100)).toBe("bg-[#EEFFCB]");
		});

		it("should return red background for scores below 90", () => {
			expect(scoreBG(89)).toBe("bg-[#FFE8E8]");
			expect(scoreBG(75)).toBe("bg-[#FFE8E8]");
			expect(scoreBG(50)).toBe("bg-[#FFE8E8]");
			expect(scoreBG(1)).toBe("bg-[#FFE8E8]");
		});

		it("should handle edge case at boundary", () => {
			expect(scoreBG(89.9)).toBe("bg-[#FFE8E8]");
			expect(scoreBG(90.0)).toBe("bg-[#EEFFCB]");
		});
	});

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
