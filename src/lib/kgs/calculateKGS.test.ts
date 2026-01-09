import { describe, expect, it } from "vitest";
import {
	applyQuestionWeight,
	calculateKGS,
	calculateKGSForAnswer,
	calculateNewKGS,
	calculateRawKGS,
} from "./calculateKGS";

describe("calculateRawKGS", () => {
	describe("correct answers without hint", () => {
		it("returns 0.0 for high confidence correct without lesson (true recall)", () => {
			expect(calculateRawKGS(true, 5, false, false)).toBe(0.0);
			expect(calculateRawKGS(true, 4, false, false)).toBe(0.0);
		});

		it("returns 0.2 for high confidence correct with lesson viewed (recognition)", () => {
			expect(calculateRawKGS(true, 5, true, false)).toBe(0.2);
			expect(calculateRawKGS(true, 4, true, false)).toBe(0.2);
		});

		it("returns 0.35 for low confidence correct without lesson (lucky guess)", () => {
			expect(calculateRawKGS(true, 1, false, false)).toBe(0.35);
			expect(calculateRawKGS(true, 2, false, false)).toBe(0.35);
		});

		it("returns 0.3 for uncertain correct (confidence 1-3)", () => {
			expect(calculateRawKGS(true, 1, true, false)).toBe(0.3);
			expect(calculateRawKGS(true, 2, true, false)).toBe(0.3);
			expect(calculateRawKGS(true, 3, false, false)).toBe(0.3);
			expect(calculateRawKGS(true, 3, true, false)).toBe(0.3);
		});
	});

	describe("correct answers with hint (scaffolded success)", () => {
		it("returns 0.4 for correct with hint regardless of confidence", () => {
			// High confidence + hint
			expect(calculateRawKGS(true, 5, false, true)).toBe(0.4);
			expect(calculateRawKGS(true, 4, true, true)).toBe(0.4);
			// Low confidence + hint
			expect(calculateRawKGS(true, 1, false, true)).toBe(0.4);
			expect(calculateRawKGS(true, 2, true, true)).toBe(0.4);
			// Medium confidence + hint
			expect(calculateRawKGS(true, 3, false, true)).toBe(0.4);
		});
	});

	describe("incorrect answers", () => {
		it("returns 0.95 for high confidence wrong (confident misconception)", () => {
			expect(calculateRawKGS(false, 5, false, false)).toBe(0.95);
			expect(calculateRawKGS(false, 5, true, false)).toBe(0.95);
			expect(calculateRawKGS(false, 4, false, false)).toBe(0.95);
			expect(calculateRawKGS(false, 4, true, false)).toBe(0.95);
		});

		it("returns 0.75 for somewhat confident wrong", () => {
			expect(calculateRawKGS(false, 3, false, false)).toBe(0.75);
			expect(calculateRawKGS(false, 3, true, false)).toBe(0.75);
		});

		it("returns 0.6 for uncertain wrong", () => {
			expect(calculateRawKGS(false, 1, false, false)).toBe(0.6);
			expect(calculateRawKGS(false, 1, true, false)).toBe(0.6);
			expect(calculateRawKGS(false, 2, false, false)).toBe(0.6);
			expect(calculateRawKGS(false, 2, true, false)).toBe(0.6);
		});

		it("hint does not help if answer is wrong", () => {
			// Hint used but still wrong - same scores as without hint
			expect(calculateRawKGS(false, 5, false, true)).toBe(0.95);
			expect(calculateRawKGS(false, 3, true, true)).toBe(0.75);
			expect(calculateRawKGS(false, 1, false, true)).toBe(0.6);
		});
	});

	describe("validation", () => {
		it("throws for invalid confidence level", () => {
			expect(() => calculateRawKGS(true, 0, false, false)).toThrow(
				"Invalid confidence level",
			);
			expect(() => calculateRawKGS(true, 6, false, false)).toThrow(
				"Invalid confidence level",
			);
			expect(() => calculateRawKGS(true, -1, false, false)).toThrow(
				"Invalid confidence level",
			);
		});
	});
});

describe("applyQuestionWeight", () => {
	it("scales raw score by question weight", () => {
		expect(applyQuestionWeight(0.5, 1.0)).toBe(0.5);
		expect(applyQuestionWeight(0.5, 0.5)).toBe(0.25);
		expect(applyQuestionWeight(1.0, 0.3)).toBeCloseTo(0.3);
		expect(applyQuestionWeight(0.95, 0.8)).toBeCloseTo(0.76);
	});

	it("returns 0 when raw score is 0", () => {
		expect(applyQuestionWeight(0, 1.0)).toBe(0);
		expect(applyQuestionWeight(0, 0.5)).toBe(0);
	});

	it("throws for invalid weight", () => {
		expect(() => applyQuestionWeight(0.5, 0)).toThrow("Invalid question weight");
		expect(() => applyQuestionWeight(0.5, -0.1)).toThrow(
			"Invalid question weight",
		);
		expect(() => applyQuestionWeight(0.5, 1.1)).toThrow(
			"Invalid question weight",
		);
	});
});

describe("calculateNewKGS", () => {
	it("returns weighted score when no previous KGS", () => {
		expect(calculateNewKGS(null, 0.5)).toBe(0.5);
		expect(calculateNewKGS(null, 0.0)).toBe(0.0);
		expect(calculateNewKGS(null, 0.95)).toBe(0.95);
	});

	it("calculates exponential moving average with alpha=0.4", () => {
		// newKGS = 0.4 * newScore + 0.6 * previousKGS
		expect(calculateNewKGS(0.5, 0.5)).toBe(0.5); // Same score = same result
		expect(calculateNewKGS(0.5, 0.0)).toBeCloseTo(0.3); // 0.4*0 + 0.6*0.5 = 0.3
		expect(calculateNewKGS(0.5, 1.0)).toBeCloseTo(0.7); // 0.4*1 + 0.6*0.5 = 0.7
		expect(calculateNewKGS(0.0, 0.95)).toBeCloseTo(0.38); // 0.4*0.95 + 0.6*0 = 0.38
	});

	it("trends toward new score over multiple observations", () => {
		let kgs = 0.8; // Start with high gap
		// Student gets it right with high confidence multiple times
		kgs = calculateNewKGS(kgs, 0.0);
		expect(kgs).toBeCloseTo(0.48);
		kgs = calculateNewKGS(kgs, 0.0);
		expect(kgs).toBeCloseTo(0.288);
		kgs = calculateNewKGS(kgs, 0.0);
		expect(kgs).toBeCloseTo(0.1728);
	});
});

describe("calculateKGS", () => {
	it("calculates full KGS with audit trail for first observation", () => {
		const result = calculateKGS({
			isCorrect: true,
			confidence: 5,
			lessonViewed: false,
			hintUsed: false,
			questionWeight: 1.0,
			previousKGS: null,
		});

		expect(result.rawScore).toBe(0.0);
		expect(result.weightedScore).toBe(0.0);
		expect(result.newKGS).toBe(0.0);
		expect(result.calculationDetails.formula).toContain("first observation");
		expect(result.calculationDetails.inputs.isCorrect).toBe(true);
	});

	it("calculates full KGS with audit trail for subsequent observation", () => {
		const result = calculateKGS({
			isCorrect: false,
			confidence: 5,
			lessonViewed: false,
			hintUsed: false,
			questionWeight: 0.5,
			previousKGS: 0.3,
		});

		expect(result.rawScore).toBe(0.95);
		expect(result.weightedScore).toBeCloseTo(0.475); // 0.95 * 0.5
		expect(result.newKGS).toBeCloseTo(0.37); // 0.4 * 0.475 + 0.6 * 0.3
		expect(result.calculationDetails.formula).toContain("0.4");
		expect(result.calculationDetails.formula).toContain("0.6");
	});

	it("handles partial question weight correctly", () => {
		const result = calculateKGS({
			isCorrect: true,
			confidence: 4,
			lessonViewed: true,
			hintUsed: false,
			questionWeight: 0.3,
			previousKGS: 0.5,
		});

		expect(result.rawScore).toBe(0.2); // Recognition
		expect(result.weightedScore).toBeCloseTo(0.06); // 0.2 * 0.3
		expect(result.newKGS).toBeCloseTo(0.324); // 0.4 * 0.06 + 0.6 * 0.5
	});

	it("calculates scaffolded success when hint is used", () => {
		const result = calculateKGS({
			isCorrect: true,
			confidence: 5,
			lessonViewed: false,
			hintUsed: true,
			questionWeight: 1.0,
			previousKGS: 0.5,
		});

		expect(result.rawScore).toBe(0.4); // Scaffolded success
		expect(result.weightedScore).toBe(0.4);
		expect(result.newKGS).toBeCloseTo(0.46); // 0.4 * 0.4 + 0.6 * 0.5
	});
});

describe("calculateKGSForAnswer", () => {
	it("calculates KGS for multiple LOs affected by one question", () => {
		const results = calculateKGSForAnswer(true, 5, false, false, [
			{ loId: 1, weight: 0.6, previousKGS: 0.5 },
			{ loId: 2, weight: 0.4, previousKGS: null },
		]);

		expect(results).toHaveLength(2);

		expect(results[0].loId).toBe(1);
		expect(results[0].result.rawScore).toBe(0.0);
		expect(results[0].result.weightedScore).toBe(0.0);
		expect(results[0].result.newKGS).toBeCloseTo(0.3); // 0.4*0 + 0.6*0.5

		expect(results[1].loId).toBe(2);
		expect(results[1].result.rawScore).toBe(0.0);
		expect(results[1].result.weightedScore).toBe(0.0);
		expect(results[1].result.newKGS).toBe(0.0); // First observation
	});

	it("calculates KGS for wrong answer affecting multiple LOs", () => {
		const results = calculateKGSForAnswer(false, 4, true, false, [
			{ loId: 10, weight: 0.5, previousKGS: 0.2 },
			{ loId: 11, weight: 0.3, previousKGS: 0.1 },
			{ loId: 12, weight: 0.2, previousKGS: 0.0 },
		]);

		expect(results).toHaveLength(3);

		// All should have rawScore of 0.95 (confident wrong)
		for (const r of results) {
			expect(r.result.rawScore).toBe(0.95);
		}

		// Weighted scores should differ based on weight
		expect(results[0].result.weightedScore).toBeCloseTo(0.475); // 0.95 * 0.5
		expect(results[1].result.weightedScore).toBeCloseTo(0.285); // 0.95 * 0.3
		expect(results[2].result.weightedScore).toBeCloseTo(0.19); // 0.95 * 0.2
	});

	it("calculates scaffolded KGS when hint is used", () => {
		const results = calculateKGSForAnswer(true, 5, false, true, [
			{ loId: 1, weight: 1.0, previousKGS: 0.5 },
		]);

		expect(results).toHaveLength(1);
		expect(results[0].result.rawScore).toBe(0.4); // Scaffolded success
		expect(results[0].result.weightedScore).toBe(0.4);
		expect(results[0].result.newKGS).toBeCloseTo(0.46); // 0.4*0.4 + 0.6*0.5
	});
});

describe("KGS score ordering", () => {
	it("worst case is confident wrong", () => {
		const confidentWrong = calculateRawKGS(false, 5, false, false);
		const uncertainWrong = calculateRawKGS(false, 1, false, false);
		const scaffoldedSuccess = calculateRawKGS(true, 5, false, true);
		const uncertainCorrect = calculateRawKGS(true, 3, true, false);
		const confidentCorrect = calculateRawKGS(true, 5, false, false);

		expect(confidentWrong).toBeGreaterThan(uncertainWrong);
		expect(uncertainWrong).toBeGreaterThan(scaffoldedSuccess);
		expect(scaffoldedSuccess).toBeGreaterThan(uncertainCorrect);
		expect(uncertainCorrect).toBeGreaterThan(confidentCorrect);
	});

	it("recognition is worse than recall", () => {
		const recall = calculateRawKGS(true, 5, false, false);
		const recognition = calculateRawKGS(true, 5, true, false);

		expect(recognition).toBeGreaterThan(recall);
	});

	it("lucky guess is worse than uncertain correct", () => {
		const luckyGuess = calculateRawKGS(true, 1, false, false);
		const uncertainCorrectWithLesson = calculateRawKGS(true, 1, true, false);

		expect(luckyGuess).toBeGreaterThan(uncertainCorrectWithLesson);
	});

	it("scaffolded success is worse than all other correct answers", () => {
		const scaffolded = calculateRawKGS(true, 5, false, true);
		const luckyGuess = calculateRawKGS(true, 1, false, false);
		const uncertainCorrect = calculateRawKGS(true, 3, true, false);
		const recognition = calculateRawKGS(true, 5, true, false);
		const recall = calculateRawKGS(true, 5, false, false);

		expect(scaffolded).toBeGreaterThan(luckyGuess);
		expect(scaffolded).toBeGreaterThan(uncertainCorrect);
		expect(scaffolded).toBeGreaterThan(recognition);
		expect(scaffolded).toBeGreaterThan(recall);
	});

	it("scaffolded success is better than any wrong answer", () => {
		const scaffolded = calculateRawKGS(true, 5, false, true);
		const uncertainWrong = calculateRawKGS(false, 1, false, false);

		expect(uncertainWrong).toBeGreaterThan(scaffolded);
	});
});
