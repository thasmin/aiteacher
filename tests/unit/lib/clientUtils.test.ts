import { describe, expect, it } from "vitest";
import {
	properCase,
	scoreBG,
	scoreToGrade,
} from "../../../src/lib/clientUtils";

describe("Client Utilities", () => {
	describe("scoreToGrade", () => {
		it("should return empty string for null score", () => {
			expect(scoreToGrade(null)).toBe("");
		});

		it("should return A+ for scores 98 and above", () => {
			expect(scoreToGrade(98)).toBe("A+");
			expect(scoreToGrade(99)).toBe("A+");
			expect(scoreToGrade(100)).toBe("A+");
		});

		it("should return A for scores 93-97", () => {
			expect(scoreToGrade(93)).toBe("A");
			expect(scoreToGrade(95)).toBe("A");
			expect(scoreToGrade(97)).toBe("A");
		});

		it("should return A- for scores 90-92", () => {
			expect(scoreToGrade(90)).toBe("A-");
			expect(scoreToGrade(91)).toBe("A-");
			expect(scoreToGrade(92)).toBe("A-");
		});

		it("should return B+ for scores 87-89", () => {
			expect(scoreToGrade(87)).toBe("B+");
			expect(scoreToGrade(88)).toBe("B+");
			expect(scoreToGrade(89)).toBe("B+");
		});

		it("should return B for scores 83-86", () => {
			expect(scoreToGrade(83)).toBe("B");
			expect(scoreToGrade(84)).toBe("B");
			expect(scoreToGrade(86)).toBe("B");
		});

		it("should return B- for scores 80-82", () => {
			expect(scoreToGrade(80)).toBe("B-");
			expect(scoreToGrade(81)).toBe("B-");
			expect(scoreToGrade(82)).toBe("B-");
		});

		it("should return C+ for scores 77-79", () => {
			expect(scoreToGrade(77)).toBe("C+");
			expect(scoreToGrade(78)).toBe("C+");
			expect(scoreToGrade(79)).toBe("C+");
		});

		it("should return C for scores 73-76", () => {
			expect(scoreToGrade(73)).toBe("C");
			expect(scoreToGrade(74)).toBe("C");
			expect(scoreToGrade(76)).toBe("C");
		});

		it("should return C- for scores 70-72", () => {
			expect(scoreToGrade(70)).toBe("C-");
			expect(scoreToGrade(71)).toBe("C-");
			expect(scoreToGrade(72)).toBe("C-");
		});

		it("should return D+ for scores 67-69", () => {
			expect(scoreToGrade(67)).toBe("D+");
			expect(scoreToGrade(68)).toBe("D+");
			expect(scoreToGrade(69)).toBe("D+");
		});

		it("should return D for scores 60-66", () => {
			expect(scoreToGrade(60)).toBe("D");
			expect(scoreToGrade(63)).toBe("D");
			expect(scoreToGrade(66)).toBe("D");
		});

		it("should return F for scores below 60", () => {
			expect(scoreToGrade(59)).toBe("F");
			expect(scoreToGrade(30)).toBe("F");
			expect(scoreToGrade(0)).toBe("F");
		});

		it("should handle edge cases correctly", () => {
			expect(scoreToGrade(97.9)).toBe("A");
			expect(scoreToGrade(98.0)).toBe("A+");
			expect(scoreToGrade(92.9)).toBe("A-");
			expect(scoreToGrade(93.0)).toBe("A");
		});
	});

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
