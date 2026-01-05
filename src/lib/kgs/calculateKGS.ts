/**
 * Knowledge Gap Score (KGS) Calculation
 *
 * KGS is a score from 0.0 (complete mastery) to 1.0 (complete gap).
 * It's calculated based on:
 * - Whether the answer was correct
 * - Student's confidence level (1-5)
 * - Whether they viewed the lesson before answering
 *
 * The formula rewards:
 * - High confidence + correct + no lesson = best (true recall)
 * - High confidence + correct + lesson viewed = good (recognition)
 * - Low confidence + correct = medium (uncertain knowledge)
 *
 * The formula penalizes:
 * - High confidence + wrong = worst (confident misconception)
 * - Low confidence + wrong = bad (uncertain and wrong)
 */

export interface KGSInput {
	isCorrect: boolean;
	confidence: number; // 1-5 scale
	lessonViewed: boolean;
	questionWeight: number; // 0-1, how much this question tests the LO
	previousKGS: number | null; // null if first entry for this LO
}

export interface KGSResult {
	rawScore: number;
	weightedScore: number;
	newKGS: number;
	calculationDetails: {
		formula: string;
		inputs: KGSInput;
		intermediateValues: {
			rawScore: number;
			weightedScore: number;
			alpha: number;
		};
	};
}

/**
 * Calculate the raw KGS before question weight is applied.
 *
 * Score matrix:
 * | Correct | Confidence | Lesson Viewed | Raw Score |
 * |---------|------------|---------------|-----------|
 * | true    | 4-5        | false         | 0.0 (recall mastery) |
 * | true    | 4-5        | true          | 0.2 (recognition) |
 * | true    | 1-2        | false         | 0.35 (lucky guess) |
 * | true    | 1-3        | any           | 0.3 (uncertain correct) |
 * | false   | 1-2        | any           | 0.6 (uncertain wrong) |
 * | false   | 3          | any           | 0.75 (somewhat confident wrong) |
 * | false   | 4-5        | any           | 0.95 (confident wrong - worst) |
 */
export function calculateRawKGS(
	isCorrect: boolean,
	confidence: number,
	lessonViewed: boolean,
): number {
	if (confidence < 1 || confidence > 5) {
		throw new Error(`Invalid confidence level: ${confidence}. Must be 1-5.`);
	}

	if (isCorrect) {
		// High confidence, no lesson = true recall (best)
		if (confidence >= 4 && !lessonViewed) return 0.0;
		// High confidence with lesson = recognition (good but not recall)
		if (confidence >= 4 && lessonViewed) return 0.2;
		// Low confidence, no lesson = lucky guess
		if (confidence <= 2 && !lessonViewed) return 0.35;
		// Uncertain but correct (medium)
		return 0.3;
	}
	// Wrong answers
	// High confidence + wrong = confident misconception (worst)
	if (confidence >= 4) return 0.95;
	// Somewhat confident + wrong
	if (confidence === 3) return 0.75;
	// Uncertain + wrong
	return 0.6;
}

/**
 * Apply the question weight to the raw score.
 * This scales the score by how much the question tests the learning objective.
 */
export function applyQuestionWeight(
	rawScore: number,
	questionWeight: number,
): number {
	if (questionWeight <= 0 || questionWeight > 1) {
		throw new Error(
			`Invalid question weight: ${questionWeight}. Must be > 0 and <= 1.`,
		);
	}
	return rawScore * questionWeight;
}

/**
 * Exponential moving average weight for combining new score with previous KGS.
 * Higher alpha = more weight to new observations.
 * 0.4 means 40% weight to new score, 60% weight to history.
 */
const ALPHA = 0.4;

/**
 * Calculate the new KGS using exponential moving average.
 * If no previous KGS exists, the new score becomes the KGS.
 */
export function calculateNewKGS(
	previousKGS: number | null,
	newWeightedScore: number,
): number {
	if (previousKGS === null) {
		return newWeightedScore;
	}
	return ALPHA * newWeightedScore + (1 - ALPHA) * previousKGS;
}

/**
 * Main calculation function that combines all steps and returns full audit details.
 */
export function calculateKGS(input: KGSInput): KGSResult {
	const rawScore = calculateRawKGS(
		input.isCorrect,
		input.confidence,
		input.lessonViewed,
	);
	const weightedScore = applyQuestionWeight(rawScore, input.questionWeight);
	const newKGS = calculateNewKGS(input.previousKGS, weightedScore);

	const formula =
		input.previousKGS === null
			? "newKGS = weightedScore (first observation)"
			: `newKGS = ${ALPHA} * weightedScore + ${1 - ALPHA} * previousKGS`;

	return {
		rawScore,
		weightedScore,
		newKGS,
		calculationDetails: {
			formula,
			inputs: input,
			intermediateValues: {
				rawScore,
				weightedScore,
				alpha: ALPHA,
			},
		},
	};
}

/**
 * Calculate KGS updates for multiple LOs affected by a single answer.
 * Returns an array of KGS results for each affected LO.
 */
export function calculateKGSForAnswer(
	isCorrect: boolean,
	confidence: number,
	lessonViewed: boolean,
	loWeights: Array<{ loId: number; weight: number; previousKGS: number | null }>,
): Array<{ loId: number; result: KGSResult }> {
	return loWeights.map(({ loId, weight, previousKGS }) => ({
		loId,
		result: calculateKGS({
			isCorrect,
			confidence,
			lessonViewed,
			questionWeight: weight,
			previousKGS,
		}),
	}));
}
